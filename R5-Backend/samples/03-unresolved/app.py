def qualified(items):
    return [x for x in items if x > 0]

if __name__ == '__main__':
    print(qualified([1, 0]))
