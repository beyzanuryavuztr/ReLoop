"""Print this computer's local-network (LAN) IPv4 address — used by the stand launchers
so that visitors' phones on the same Wi-Fi can open passport QR codes.

No packet is sent: connecting a UDP socket only asks the OS which interface it would
route through. Falls back to 127.0.0.1 if there is no network.
"""
import socket


def lan_ip() -> str:
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))
        ip = s.getsockname()[0]
    except OSError:
        ip = "127.0.0.1"
    finally:
        s.close()
    return ip


if __name__ == "__main__":
    print(lan_ip())
