#!/usr/bin/env python3
"""Reads the Steam Deck's built-in controller from hidraw and forwards its reports.

stdout: raw 64-byte input reports, only when a control changed (IMU noise is ignored).
stderr: one status line per change: "device /dev/hidrawN" or "error <reason>".
Runs until stdin closes (the parent quits). Non-blocking, so a silent node never stalls it.
"""
import os
import select
import sys

VALVE, DECK_PIDS = '000028DE', {'00001205'}


def change_key(data):
    # Buttons, pads and triggers exactly; sticks quantised to ~3% so resting jitter is ignored.
    sticks = bytes((int.from_bytes(data[i:i + 2], 'little', signed=True) >> 10) & 0xff for i in (48, 50, 52, 54))
    return data[8:24] + data[44:48] + sticks


def status(msg):
    sys.stderr.write(msg + '\n')
    sys.stderr.flush()


def candidates():
    out = []
    try:
        names = os.listdir('/sys/class/hidraw')
    except OSError:
        return out
    for n in sorted(names):
        try:
            with open(f'/sys/class/hidraw/{n}/device/uevent') as f:
                ev = f.read()
        except OSError:
            continue
        for line in ev.splitlines():
            if line.startswith('HID_ID='):
                _bus, vid, pid = line[7:].split(':')
                if vid.upper() == VALVE and pid.upper() in DECK_PIDS:
                    out.append(f'/dev/{n}')
    return out


def main():
    out = sys.stdout.buffer
    last_status = None
    while True:
        fds, err = {}, 'error no-device'
        for dev in candidates():
            try:
                fds[os.open(dev, os.O_RDONLY | os.O_NONBLOCK)] = dev
            except OSError as e:
                err = f'error {e.strerror or e} ({dev})'
        if not fds:
            if err != last_status:
                status(err)
                last_status = err
            if select.select([0], [], [], 5)[0] and not os.read(0, 64):
                return
            continue
        active, prev = None, None
        try:
            while True:
                ready, _, _ = select.select(list(fds) + [0], [], [], 2.0)
                if 0 in ready and not os.read(0, 64):
                    return
                for fd in ready:
                    if fd == 0:
                        continue
                    try:
                        data = os.read(fd, 64)
                    except BlockingIOError:
                        continue
                    if not data:
                        raise OSError('device closed')
                    if len(data) < 56 or data[0] != 0x01 or data[2] != 0x09:
                        continue
                    if active is None:
                        active = fd
                        for other in [f for f in fds if f != fd]:
                            os.close(other)
                            del fds[other]
                        status(f'device {fds[fd]}')
                        last_status = None
                    key = change_key(data)
                    if key != prev:
                        prev = key
                        out.write(data.ljust(64, b'\0')[:64])
                        out.flush()
        except OSError as e:
            for fd in fds:
                try:
                    os.close(fd)
                except OSError:
                    pass
            status(f'error {e}')
            last_status = None
            select.select([], [], [], 2)


if __name__ == '__main__':
    try:
        main()
    except (KeyboardInterrupt, BrokenPipeError):
        pass
