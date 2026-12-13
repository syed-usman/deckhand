#!/usr/bin/env python3
"""Minimal PTY bridge: runs a command in a pseudo-terminal.

stdin  -> terminal input
stdout <- terminal output (raw bytes)
fd 3   <- control channel, one command per line: "resize <cols> <rows>"

Pure standard library, so Deckhand needs no native Node modules.
"""
import errno
import fcntl
import os
import pty
import select
import signal
import struct
import sys
import termios


def set_size(fd, cols, rows):
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))


def main():
    if len(sys.argv) < 4:
        sys.stderr.write("usage: pty_bridge.py <cols> <rows> <command> [args...]\n")
        return 2
    cols, rows, argv = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3:]

    pid, master = pty.fork()
    if pid == 0:
        os.environ.setdefault("TERM", "xterm-256color")
        os.environ.setdefault("COLORTERM", "truecolor")
        try:
            os.execvp(argv[0], argv)
        except OSError as e:
            sys.stderr.write(f"deckhand: cannot start {argv[0]}: {e}\n")
            os._exit(127)

    set_size(master, cols, rows)
    os.kill(pid, signal.SIGWINCH)

    stdin_fd, stdout_fd = sys.stdin.fileno(), sys.stdout.fileno()
    try:
        ctl = os.fdopen(3, "rb", buffering=0)
    except OSError:
        ctl = None
    ctl_buf = b""
    watch = [master, stdin_fd] + ([ctl] if ctl else [])

    while True:
        try:
            readable, _, _ = select.select(watch, [], [])
        except InterruptedError:
            continue
        if master in readable:
            try:
                data = os.read(master, 65536)
            except OSError as e:
                if e.errno == errno.EIO:  # child closed the terminal
                    break
                raise
            if not data:
                break
            os.write(stdout_fd, data)
        if stdin_fd in readable:
            data = os.read(stdin_fd, 65536)
            if not data:  # parent went away: hang up the child
                os.kill(pid, signal.SIGHUP)
                break
            os.write(master, data)
        if ctl and ctl in readable:
            chunk = ctl.read(4096)
            if not chunk:
                watch.remove(ctl)
                ctl = None
                continue
            ctl_buf += chunk
            while b"\n" in ctl_buf:
                line, ctl_buf = ctl_buf.split(b"\n", 1)
                parts = line.decode(errors="ignore").split()
                if len(parts) == 3 and parts[0] == "resize":
                    set_size(master, int(parts[1]), int(parts[2]))
                    try:
                        os.kill(pid, signal.SIGWINCH)
                    except ProcessLookupError:
                        pass

    _, status = os.waitpid(pid, 0)
    return os.waitstatus_to_exitcode(status) if hasattr(os, "waitstatus_to_exitcode") else 0


if __name__ == "__main__":
    sys.exit(main())
