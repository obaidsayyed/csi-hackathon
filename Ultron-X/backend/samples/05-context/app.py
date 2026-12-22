"""Static demo only. R5 does not install or run this application."""

from formatting import display_name


def preview():
    submitted = input("Domain to display: ")
    return display_name(submitted)


if __name__ == "__main__":
    print(preview())
