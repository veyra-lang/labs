"""Read-only checks shared by the VM and the public GitHub Actions check."""
import base64
import http.client
import json
import os
import re
import sys
import time
from contextlib import closing

ORIGIN = "https://veyra-lang.github.io"


def connect(port):
    if port:
        return http.client.HTTPConnection("127.0.0.1", port, timeout=4)
    return http.client.HTTPSConnection("mp.leonida-drive.io", timeout=8)


def health(port=None):
    with closing(connect(port)) as conn:
        conn.request("GET", "/rally/health")
        response = conn.getresponse()
        if response.status != 200:
            raise RuntimeError(f"Health returned HTTP {response.status}")
        info = json.loads(response.read(8192))
        if info.get("ok") is not True:
            raise RuntimeError("Server not ready")
        return info


def upgrade(port, origin, expected):
    with closing(connect(port)) as conn:
        conn.request("GET", "/rally/ws", headers={
            "Origin": origin,
            "Connection": "Upgrade",
            "Upgrade": "websocket",
            "Sec-WebSocket-Version": "13",
            "Sec-WebSocket-Key": base64.b64encode(os.urandom(16)).decode(),
        })
        with conn.getresponse() as response:
            if response.status != expected:
                raise RuntimeError(f"Game socket returned {response.status}, wanted {expected}")
            if expected != 101:
                return
            # The first frame is the small, unfragmented JSON greeting. No player is created.
            stream = response.fp
            frame = stream.read(2)
            if len(frame) != 2 or frame[0] != 0x81 or frame[1] > 126:
                raise RuntimeError("Invalid greeting frame")
            size = frame[1] if frame[1] < 126 else int.from_bytes(stream.read(2), "big")
            if size > 4096:
                raise RuntimeError("Unexpected greeting size")
            return json.loads(stream.read(size))


def check(port, revision, fingerprint=None, seconds=20):
    end = time.monotonic() + seconds
    while True:
        try:
            info = health(port)
            if info.get("revision") != revision or not re.fullmatch("[a-f0-9]{40}", revision):
                raise RuntimeError("Wrong Rover server revision")
            if not re.fullmatch("[a-f0-9]{16}", info.get("print", "")):
                raise RuntimeError("Missing simulation fingerprint")
            if fingerprint and info["print"] != fingerprint:
                raise RuntimeError("Wrong simulation fingerprint")
            hello = upgrade(port, ORIGIN, 101)
            if (hello.get("op") != "hello" or hello.get("protocol") != 1
                    or hello.get("upto", 0) < 2 or hello.get("print") != info["print"]):
                raise RuntimeError("Incompatible game handshake")
            upgrade(port, "https://invalid.example", 403)
            return info
        except (OSError, ValueError, RuntimeError, http.client.HTTPException):
            if time.monotonic() >= end:
                raise
            time.sleep(0.5)


if __name__ == "__main__":
    result = check(None, sys.argv[1], sys.argv[2])
    print("Public health and game socket OK", result["revision"], result["print"])
