"""Example of a legacy lookup key contract. No network or account operations."""

from pathlib import Path

import certifi
import idna


def directory_key(domain):
    return idna.encode(domain.strip(), uts46=True, transitional=True).decode("ascii")


def has_local_bundle():
    return Path(certifi.where()).is_file()


if __name__ == "__main__":
    print(directory_key(input("Directory lookup: ")))
