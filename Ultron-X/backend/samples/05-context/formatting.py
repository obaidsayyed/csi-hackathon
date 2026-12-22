from idna import encode as to_ascii


def display_name(domain):
    return to_ascii(domain)
