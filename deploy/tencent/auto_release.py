#!/usr/bin/env python3
"""Poll the mirrored main branch. systemd serializes calls to this service."""

import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import time

HOME = Path.home()
BASE = Path("/opt/rental-hub")
STATE = HOME / ".rental-hub-auto.json"
STAMP = HOME / ".rental-hub-auto-revision"
STABLE_SECONDS = 5 * 60
MAX_RETRIES = 3
# 主机发布器仅在未取得发布锁且尚未开始发布时返回此码。
RELEASE_LOCK_BUSY = 75
KEEP_RELEASES = 4
TAG = re.compile(r"local\.[a-zA-Z0-9]{8}")


def write(path, content):
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(content)
    tmp.replace(path)


def mirror_head():
    result = subprocess.check_output(
        ["git", "ls-remote", "--exit-code", "git@gitee.com:shen0000/rental-hub.git",
         "refs/heads/main"],
        env=dict(os.environ, GIT_SSH_COMMAND=(
            f"ssh -o BatchMode=yes -o StrictHostKeyChecking=yes -o IdentitiesOnly=yes -i {HOME}/.ssh/gitee"
        )), text=True, timeout=30,
    )
    sha, ref = result.split()
    if not re.fullmatch("[a-f0-9]{40}", sha) or ref != "refs/heads/main":
        raise ValueError("Unexpected mirror ref")
    return sha


def ready(sha):
    return subprocess.run(["/usr/local/bin/rental-hub-ci", sha]).returncode == 0


def deploy(sha):
    return subprocess.run(
        ["/usr/local/bin/rental-hub-release"],
        env=dict(os.environ, SSH_ORIGINAL_COMMAND=f"deploy {sha}"),
    ).returncode


def active_releases():
    return [Path(line) for line in (BASE / "releases.state").read_text().splitlines() if line]


def prune(history):
    # 仅清理由本任务记录的成功版本，回滚指针和手工版本引用的镜像必须保留。
    roots = BASE / "releases"
    active = active_releases()
    for tag in history[KEEP_RELEASES:]:
        directory = roots / tag
        if not TAG.fullmatch(tag) or directory.is_symlink() or directory in active:
            continue
        if not directory.exists():
            history.remove(tag)
            continue
        images = [f"rental-hub/{service}:{tag}" for service in ("api", "web")]
        references = {
            line.partition("=")[2]
            for path in roots.glob("*/images.env") if path.parent != directory
            for line in path.read_text().splitlines()
        }
        if references.intersection(images):
            continue
        for image in images:
            found = subprocess.check_output(
                ["docker", "image", "ls", "-q", image], text=True,
            )
            if found.strip():
                subprocess.run(["docker", "image", "rm", image], check=True)
        shutil.rmtree(directory)
        history.remove(tag)


def poll(sha, now):
    state = json.loads(STATE.read_text()) if STATE.exists() else {}
    history = state.setdefault("history", [])

    def save():
        write(STATE, json.dumps(state) + "\n")

    if not STATE.exists() and STAMP.exists():
        current = active_releases()[0]
        revision = current / "revision"
        if (current.parent == BASE / "releases" and TAG.fullmatch(current.name)
                and revision.exists() and revision.read_text().strip() == STAMP.read_text().strip()):
            history.append(current.name)
    if state.get("sha") != sha:
        state.update(sha=sha, since=now, attempts=0)
        save()
    if STAMP.exists() and STAMP.read_text().strip() == sha:
        return
    if now - state["since"] < STABLE_SECONDS:
        print(f"{sha} 等待镜像 main 稳定满 5 分钟")
        return
    if state["attempts"] >= 1 + MAX_RETRIES:
        print(f"{sha} 重试已达上限，等待新提交或人工处理")
        return
    if not ready(sha):
        print("等待 GitHub main 与镜像一致且 CI 通过")
        return
    # 发布器自行获取同一把锁。备份占用时推迟执行，不消耗次数。
    with (HOME / ".release.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            print("备份或发布正在执行")
            return
    state["attempts"] += 1
    save()
    print(f'{sha} 第 {state["attempts"]} 次发布', flush=True)
    result = deploy(sha)
    if result == RELEASE_LOCK_BUSY:
        # 预检释放锁到发布器加锁之间，备份可能先获得锁。
        state["attempts"] -= 1
        save()
        print("发布器未取得锁，等待下一轮")
        return
    if result:
        raise SystemExit(result)
    write(STAMP, sha + "\n")
    with (HOME / ".release.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        current = active_releases()[0]
        if (current.parent == BASE / "releases" and TAG.fullmatch(current.name)
                and (current / "revision").read_text().strip() == sha):
            if current.name not in history:
                history.insert(0, current.name)
                save()
            prune(history)
            save()


if __name__ == "__main__":
    os.umask(0o077)
    poll(mirror_head(), int(time.time()))
