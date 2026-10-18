import path from 'node:path';

const WRITE_METHODS = new Set([
  'save',
  'update',
  'insert',
  'upsert',
  'delete',
  'softDelete',
  'softRemove',
  'restore',
  'remove',
  'increment',
  'decrement',
]);

function normalize(filePath) {
  return filePath.split(path.sep).join('/');
}

function modulePathOf(filePath) {
  const normalized = normalize(filePath);
  const index = normalized.indexOf('apps/api/src/modules/');
  return index >= 0 ? normalized.slice(index) : null;
}

function domainOf(filePath) {
  return modulePathOf(filePath)?.split('/')[4] ?? null;
}

function propertyName(node) {
  return node?.type === 'MemberExpression' &&
    !node.computed &&
    node.property.type === 'Identifier'
    ? node.property.name
    : null;
}

function entityFromRepositoryType(typeAnnotation) {
  const type = typeAnnotation?.typeAnnotation;
  if (
    type?.type !== 'TSTypeReference' ||
    type.typeName.type !== 'Identifier' ||
    type.typeName.name !== 'Repository'
  ) {
    return null;
  }
  const parameters = type.typeParameters ?? type.typeArguments;
  const entityType = parameters?.params[0];
  return entityType?.type === 'TSTypeReference' &&
    entityType.typeName.type === 'Identifier'
    ? entityType.typeName.name
    : null;
}

export default {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Disallow a domain module from writing entities owned by another domain module.',
    },
    schema: [
      {
        type: 'object',
        properties: {
          allowFiles: {
            type: 'array',
            items: { type: 'string' },
          },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      crossDomainWrite:
        '{{sourceDomain}} 模块不得直接写入 {{ownerDomain}} 模块的 {{entity}}；请调用 {{ownerDomain}} 的公开服务方法。',
    },
  },

  create(context) {
    const filename = context.filename;
    const relativePath = modulePathOf(filename);
    const sourceDomain = domainOf(filename);
    if (!relativePath || !sourceDomain) return {};

    const allowFiles = new Set(context.options[0]?.allowFiles ?? []);
    if (allowFiles.has(relativePath)) return {};

    const entities = new Map();
    const repositoryAliases = new Map();
    const injectedRepositories = new Map();

    function repositoryFromCall(node) {
      if (
        node?.type !== 'CallExpression' ||
        propertyName(node.callee) !== 'getRepository'
      ) {
        return null;
      }
      const entityArgument = node.arguments[0];
      return entityArgument?.type === 'Identifier'
        ? (entities.get(entityArgument.name) ?? null)
        : null;
    }

    function repositoriesInCallChain(node, found = []) {
      if (!node) return found;
      if (node.type === 'CallExpression') {
        const repository = repositoryFromCall(node);
        if (repository) found.push(repository);
        repositoriesInCallChain(node.callee, found);
      } else if (node.type === 'MemberExpression') {
        repositoriesInCallChain(node.object, found);
      }
      return found;
    }

    function repositoryFromTarget(node) {
      if (node?.type === 'Identifier') {
        const alias = repositoryAliases.get(node.name);
        return alias ? [alias] : [];
      }
      if (
        node?.type === 'MemberExpression' &&
        node.object.type === 'ThisExpression' &&
        node.property.type === 'Identifier'
      ) {
        const repository = injectedRepositories.get(node.property.name);
        return repository ? [repository] : [];
      }
      return repositoriesInCallChain(node);
    }

    function trackInjectedRepository(parameter) {
      if (parameter?.type !== 'Identifier') return;
      const entityName = entityFromRepositoryType(parameter.typeAnnotation);
      const entity = entityName ? entities.get(entityName) : null;
      if (entity) injectedRepositories.set(parameter.name, entity);
    }

    return {
      ImportDeclaration(node) {
        if (typeof node.source.value !== 'string') return;
        const resolved = normalize(
          path.resolve(path.dirname(filename), node.source.value),
        );
        const match = resolved.match(
          /apps\/api\/src\/modules\/([^/]+)\/entities\//,
        );
        if (!match) return;
        for (const specifier of node.specifiers) {
          if (specifier.type !== 'ImportSpecifier') continue;
          entities.set(specifier.local.name, {
            ownerDomain: match[1],
            entity:
              specifier.imported.type === 'Identifier'
                ? specifier.imported.name
                : specifier.imported.value,
          });
        }
      },

      VariableDeclarator(node) {
        if (node.id.type !== 'Identifier') return;
        const repository = repositoryFromCall(node.init);
        if (repository) repositoryAliases.set(node.id.name, repository);
      },

      TSParameterProperty(node) {
        trackInjectedRepository(node.parameter);
      },

      PropertyDefinition(node) {
        if (node.key.type === 'Identifier') {
          trackInjectedRepository({
            type: 'Identifier',
            name: node.key.name,
            typeAnnotation: node.typeAnnotation,
          });
        }
      },

      CallExpression(node) {
        const method = propertyName(node.callee);
        if (!method || !WRITE_METHODS.has(method)) return;
        const repositories = repositoryFromTarget(node.callee.object);
        const reported = new Set();
        for (const repository of repositories) {
          if (repository.ownerDomain === sourceDomain) continue;
          const key = `${repository.ownerDomain}:${repository.entity}`;
          if (reported.has(key)) continue;
          reported.add(key);
          context.report({
            node,
            messageId: 'crossDomainWrite',
            data: {
              sourceDomain,
              ownerDomain: repository.ownerDomain,
              entity: repository.entity,
            },
          });
        }
      },
    };
  },
};
