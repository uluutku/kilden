"""Decides whether a shape script is safe to run.

Shape scripts are written by a language model, so they only get the shape commands, math and random.
Attributes work with an allowlist: frames, tracebacks and code objects all lead out of a sandbox, and
a list of forbidden names always misses one.
"""

import ast
import math

MAX_LENGTH = 60_000

ALLOWED_MODULES = {"math", "random"}

SHAPE_COMMANDS = "box cyl ball lathe plate tube ellipse rrect"
RANDOM_FUNCTIONS = (
    "random uniform randint randrange choice choices shuffle sample gauss triangular seed"
)
COLLECTION_METHODS = (
    "append extend insert pop remove reverse sort index count copy keys values items get update "
    "setdefault add union intersection difference discard"
)
TEXT_METHODS = "join split strip lstrip rstrip lower upper replace startswith endswith zfill"

ALLOWED_ATTRIBUTES = {
    *SHAPE_COMMANDS.split(),
    *RANDOM_FUNCTIONS.split(),
    *COLLECTION_METHODS.split(),
    *TEXT_METHODS.split(),
    *(name for name in dir(math) if not name.startswith("_")),
}

FORBIDDEN_NAMES = set(
    "open exec eval compile getattr setattr delattr globals locals vars input breakpoint type "
    "object super dir memoryview help exit quit classmethod".split()
)

FORBIDDEN_SYNTAX = (
    ast.ClassDef,
    ast.AsyncFunctionDef,
    ast.Await,
    ast.Global,
    ast.Nonlocal,
    ast.With,
    ast.Try,
    ast.Match,
    ast.Yield,
    ast.YieldFrom,
)


class ScriptRejected(Exception):
    pass


def check_script(code):
    """Raises ScriptRejected when the script uses anything that is not allowed."""
    if len(code) > MAX_LENGTH:
        raise ScriptRejected("Script is too long")
    for node in ast.walk(ast.parse(code)):
        if isinstance(node, (ast.Import, ast.ImportFrom)):
            check_import(node)
        elif isinstance(node, ast.Attribute):
            if node.attr not in ALLOWED_ATTRIBUTES or not isinstance(node.ctx, ast.Load):
                raise ScriptRejected(f"Attribute not allowed: {node.attr}")
        elif isinstance(node, ast.Name):
            if node.id in FORBIDDEN_NAMES or node.id.startswith("__"):
                raise ScriptRejected(f"Name not allowed: {node.id}")
        elif isinstance(node, FORBIDDEN_SYNTAX):
            raise ScriptRejected(f"This construct is not supported: {type(node).__name__}")


def check_import(node):
    plain = isinstance(node, ast.Import) and all(
        alias.name in ALLOWED_MODULES and not alias.asname for alias in node.names
    )
    if not plain:
        raise ScriptRejected("Only math and random can be used in the script")
