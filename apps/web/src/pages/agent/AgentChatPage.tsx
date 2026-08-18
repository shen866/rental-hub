import { RobotOutlined, PlusOutlined, SendOutlined } from '@ant-design/icons';
import { useQueryClient } from '@tanstack/react-query';
import {
  App,
  Button,
  Empty,
  Input,
  Layout,
  List,
  Spin,
  Typography,
} from 'antd';
import { useEffect, useRef, useState } from 'react';
import {
  useAgentsControllerList,
  useConversationsControllerCreate,
  useConversationsControllerList,
  useConversationsControllerListMessages,
  useConversationsControllerSendMessage,
} from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';

const { Sider, Content } = Layout;
const { TextArea } = Input;
const { Title, Text } = Typography;

interface ConversationItem {
  id: string;
  title?: string | null;
  agentId: string;
  updatedAt: string;
}

interface MessageItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export default function AgentChatPage() {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();

  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [selectedConversationId, setSelectedConversationId] = useState<
    string | null
  >(null);
  const [inputValue, setInputValue] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const { data: agentsResp } = useAgentsControllerList();
  const agents: Array<{ id: string; name: string; description?: string | null }> =
    (agentsResp?.data as Array<{ id: string; name: string; description?: string | null }>) ?? [];

  const { data: conversationsResp } = useConversationsControllerList();
  const conversations: ConversationItem[] =
    ((conversationsResp?.data as ConversationItem[]) ?? []);

  const { data: messagesResp, isFetching: isMessagesLoading } =
    useConversationsControllerListMessages(
      selectedConversationId ?? '',
      { query: { enabled: !!selectedConversationId } },
    );
  const messages: MessageItem[] =
    ((messagesResp?.data as MessageItem[]) ?? []);

  const createConversationMutation = useConversationsControllerCreate({
    mutation: {
      onSuccess: (resp) => {
        queryClient.invalidateQueries({ queryKey: ['/api/conversations'] });
        const conv = resp?.data as ConversationItem;
        if (conv) setSelectedConversationId(conv.id);
      },
      onError: showError,
    },
  });

  const sendMessageMutation = useConversationsControllerSendMessage({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: [
            `/api/conversations/${selectedConversationId}/messages`,
          ],
        });
        queryClient.invalidateQueries({ queryKey: ['/api/conversations'] });
        setInputValue('');
      },
      onError: showError,
    },
  });

  useEffect(() => {
    if (agents.length > 0 && !selectedAgentId) {
      setSelectedAgentId(agents[0].id);
    }
  }, [agents, selectedAgentId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleNewConversation = () => {
    if (!selectedAgentId) {
      message.warning('请先选择一个 Agent');
      return;
    }
    createConversationMutation.mutate({
      data: { agentId: selectedAgentId },
    });
  };

  const handleSend = () => {
    if (!inputValue.trim()) return;
    if (!selectedConversationId) {
      if (!selectedAgentId) {
        message.warning('请先选择一个 Agent');
        return;
      }
      createConversationMutation.mutate(
        { data: { agentId: selectedAgentId } },
        {
          onSuccess: (resp) => {
            const conv = resp?.data as ConversationItem;
            if (!conv) return;
            setSelectedConversationId(conv.id);
            sendMessageMutation.mutate(
              { id: conv.id, data: { content: inputValue.trim() } },
              {
                onSuccess: () => {
                  queryClient.invalidateQueries({
                    queryKey: [`/api/conversations/${conv.id}/messages`],
                  });
                  queryClient.invalidateQueries({
                    queryKey: ['/api/conversations'],
                  });
                  setInputValue('');
                },
                onError: showError,
              },
            );
          },
          onError: showError,
        },
      );
    } else {
      sendMessageMutation.mutate({
        id: selectedConversationId,
        data: { content: inputValue.trim() },
      });
    }
  };

  const formatTime = (dateStr: string) => {
    const d = new Date(dateStr);
    return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  };

  return (
    <Layout style={{ height: 'calc(100vh - 112px)', background: '#fff' }}>
      <Sider
        width={260}
        style={{
          borderRight: '1px solid #f0f0f0',
          background: '#fafafa',
          overflow: 'auto',
        }}
      >
        <div style={{ padding: 12 }}>
          <Title level={5} style={{ marginBottom: 12 }}>
            AI 助手
          </Title>

          <div style={{ marginBottom: 16 }}>
            <Text type="secondary" style={{ fontSize: 12 }}>
              选择 Agent
            </Text>
            <List
              size="small"
              dataSource={agents}
              locale={{ emptyText: '暂无 Agent，请先在管理页创建' }}
              renderItem={(agent) => (
                <List.Item
                  style={{
                    padding: '8px 12px',
                    cursor: 'pointer',
                    background:
                      selectedAgentId === agent.id ? '#e6f4ff' : 'transparent',
                    borderRadius: 4,
                  }}
                  onClick={() => setSelectedAgentId(agent.id)}
                >
                  <Text strong style={{ fontSize: 13 }}>
                    {agent.name}
                  </Text>
                </List.Item>
              )}
            />
          </div>

          <Button
            type="primary"
            icon={<PlusOutlined />}
            block
            onClick={handleNewConversation}
            disabled={!selectedAgentId}
            loading={createConversationMutation.isPending}
          >
            新建对话
          </Button>

          <div style={{ marginTop: 16 }}>
            <Text type="secondary" style={{ fontSize: 12 }}>
              历史对话
            </Text>
            <List
              size="small"
              dataSource={conversations}
              locale={{ emptyText: '暂无对话记录' }}
              renderItem={(conv) => (
                <List.Item
                  style={{
                    padding: '8px 12px',
                    cursor: 'pointer',
                    background:
                      selectedConversationId === conv.id
                        ? '#e6f4ff'
                        : 'transparent',
                    borderRadius: 4,
                  }}
                  onClick={() => setSelectedConversationId(conv.id)}
                >
                  <div
                    style={{
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      fontSize: 13,
                    }}
                  >
                    {conv.title || '新对话'}
                  </div>
                  <Text type="secondary" style={{ fontSize: 11 }}>
                    {formatTime(conv.updatedAt)}
                  </Text>
                </List.Item>
              )}
            />
          </div>
        </div>
      </Sider>

      <Content style={{ display: 'flex', flexDirection: 'column' }}>
        {selectedConversationId ? (
          <>
            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: 24,
                background: '#f5f5f5',
              }}
            >
              <Spin spinning={isMessagesLoading}>
                {messages.length === 0 ? (
                  <Empty description="开始你的第一条消息吧" />
                ) : (
                  <div style={{ maxWidth: 800, margin: '0 auto' }}>
                    {messages.map((msg) => (
                      <div
                        key={msg.id}
                        style={{
                          marginBottom: 16,
                          display: 'flex',
                          justifyContent:
                            msg.role === 'user' ? 'flex-end' : 'flex-start',
                        }}
                      >
                        {msg.role === 'assistant' && (
                          <div
                            style={{
                              marginRight: 8,
                              width: 32,
                              height: 32,
                              borderRadius: '50%',
                              background: '#1677ff',
                              color: '#fff',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            <RobotOutlined />
                          </div>
                        )}
                        <div
                          style={{
                            maxWidth: '70%',
                            padding: '10px 14px',
                            borderRadius:
                              msg.role === 'user'
                                ? '12px 12px 2px 12px'
                                : '12px 12px 12px 2px',
                            background:
                              msg.role === 'user' ? '#1677ff' : '#fff',
                            color: msg.role === 'user' ? '#fff' : '#333',
                            whiteSpace: 'pre-wrap',
                            wordBreak: 'break-word',
                            boxShadow: '0 1px 2px rgba(0,0,0,0.06)',
                          }}
                        >
                          {msg.content}
                        </div>
                      </div>
                    ))}
                    <div ref={messagesEndRef} />
                  </div>
                )}
              </Spin>
            </div>
            <div
              style={{
                padding: 16,
                borderTop: '1px solid #f0f0f0',
                background: '#fff',
              }}
            >
              <div
                style={{
                  maxWidth: 800,
                  margin: '0 auto',
                  display: 'flex',
                  gap: 8,
                }}
              >
                <TextArea
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  onPressEnter={(e) => {
                    if (!e.shiftKey) {
                      e.preventDefault();
                      handleSend();
                    }
                  }}
                  placeholder="输入消息，Enter 发送，Shift+Enter 换行"
                  autoSize={{ minRows: 1, maxRows: 4 }}
                  style={{ flex: 1, resize: 'none' }}
                  disabled={sendMessageMutation.isPending}
                />
                <Button
                  type="primary"
                  icon={<SendOutlined />}
                  onClick={handleSend}
                  loading={sendMessageMutation.isPending}
                  disabled={!inputValue.trim()}
                >
                  发送
                </Button>
              </div>
            </div>
          </>
        ) : (
          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={
                <div>
                  <p style={{ marginBottom: 8 }}>选择或创建一个对话开始</p>
                  {agents.length === 0 && (
                    <Text type="secondary">
                      还没有配置 Agent，请前往"Agent 管理"页创建
                    </Text>
                  )}
                </div>
              }
            >
              {agents.length > 0 && (
                <Button type="primary" onClick={handleNewConversation}>
                  开始新对话
                </Button>
              )}
            </Empty>
          </div>
        )}
      </Content>
    </Layout>
  );
}