"""Package the rendered PNGs into the standard macOS ICNS resource container."""
from pathlib import Path
from struct import pack
from sys import argv

icons = {
    b"icp4": "16x16",
    b"icp5": "32x32",
    b"icp6": "32x32@2x",
    b"ic07": "128x128",
    b"ic08": "256x256",
    b"ic09": "512x512",
    b"ic10": "512x512@2x",
    b"ic11": "16x16@2x",
    b"ic12": "32x32@2x",
    b"ic13": "128x128@2x",
    b"ic14": "256x256@2x",
}

def entry(kind, payload):
    return pack(">4sI", kind, 8 + len(payload)) + payload

source = Path(argv[1])
chunks = [entry(kind, (source / f"icon_{name}.png").read_bytes()) for kind, name in icons.items()]
Path(argv[2]).write_bytes(entry(b"icns", b"".join(chunks)))
