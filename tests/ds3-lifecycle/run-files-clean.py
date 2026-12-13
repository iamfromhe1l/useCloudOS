"""Current Files admission; historical generic driver remains separate."""
import sys

from run import run


def main(args, runner=run):
    if len(args) != 6 or tuple(args[:2]) != ("files", "clean"):
        raise ValueError("only files clean qualification is currently authorized")
    runner(*args)


if __name__ == "__main__":
    main(sys.argv[1:])
