"""Local display utility. No DNS lookup or network requests."""

from pathlib import Path

import certifi
import idna


def display_domain(domain):
    return idna.encode(domain.strip()).decode("ascii")


def has_local_bundle():
    return Path(certifi.where()).is_file()


if __name__ == "__main__":
    print(display_domain(input("Domain for display: ")))
