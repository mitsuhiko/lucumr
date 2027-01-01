from pygments.lexer import RegexLexer
from pygments.lexers.php import PhpLexer
from pygments.token import (
    Comment,
    Keyword,
    Name,
    Number,
    Operator,
    Punctuation,
    String,
    Whitespace,
)


class PhpInlineLexer(PhpLexer):
    """PHP lexer variant that starts in inline PHP mode."""

    name = "PHP Inline"
    aliases = ["phpinline"]
    filenames = []
    mimetypes = []

    def __init__(self, **options):
        options.setdefault("startinline", True)
        super().__init__(**options)


class MlangLexer(RegexLexer):
    """mlang, the small language of the post "Agents Don't Hallucinate" (2027-01-01)."""

    name = "mlang"
    aliases = ["mlang"]
    filenames = []
    mimetypes = []

    tokens = {
        "root": [
            (r"\s+", Whitespace),
            (r"//.*?$", Comment.Single),
            (r"/\*.*?\*/", Comment.Multiline),
            (
                (
                    r"\b(let|var|type|match|fn|if|else|while|scope|spawn|await"
                    r"|import|as|pub)\b"
                ),
                Keyword,
            ),
            (r"\b(true|false)\b", Keyword.Constant),
            (r"\b(i64|bool|str|unit|never|task|listener|conn|bytes)\b", Keyword.Type),
            (r'"(\\.|[^"\\])*"', String),
            (r"'(\\x[0-9a-fA-F]{2}|\\.|[^'\\])'", String.Char),
            (r"\d+", Number.Integer),
            (r"\b[A-Z][A-Za-z0-9_]*\b", Name.Class),
            (r"\b[a-z_][A-Za-z0-9_]*(?=\()", Name.Function),
            (r"[A-Za-z_][A-Za-z0-9_]*", Name),
            (r"->|=>|==|!=|<=|>=|&&|\|\||[=+\-*/%!<>|?]", Operator),
            (r"[(){}\[\]:;,.]", Punctuation),
        ],
    }
