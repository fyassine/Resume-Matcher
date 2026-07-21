"""
Offline simulation test for _extract_choice_text bug diagnosis.
Uses mock objects that mirror the actual Gemini/LiteLLM response structure
seen in production — NO real API calls.

Run with:
  uv run python tests/unit/test_extract_choice_text.py
"""

import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent.parent.parent))

from app.llm import _extract_choice_text, _extract_message_text, _extract_text_parts, _join_text_parts


# ---------------------------------------------------------------------------
# Helpers to build mock objects that mimic litellm's response structure
# ---------------------------------------------------------------------------

class MockMessage:
    def __init__(self, content, thinking_blocks=None, thought_signatures=None,
                 reasoning_content=None):
        self.content = content
        self.thinking_blocks = thinking_blocks or []
        self.reasoning_content = reasoning_content
        # Simulate LiteLLM's provider_specific_fields dict
        self.provider_specific_fields = {
            "thought_signatures": thought_signatures or []
        }


class MockChoice:
    def __init__(self, message, finish_reason="stop", text=None):
        self.message = message
        self.finish_reason = finish_reason
        self.text = text


# ---------------------------------------------------------------------------
# Test cases
# ---------------------------------------------------------------------------

def test_plain_string_content():
    """Standard case: content is a plain string like 'Hello!'"""
    msg = MockMessage(content="Hello!")
    choice = MockChoice(message=msg)
    result = _extract_choice_text(choice)
    assert result == "Hello!", f"Expected 'Hello!', got {result!r}"
    print("✅  test_plain_string_content passed")


def test_empty_content_with_thinking_blocks():
    """
    Gemini response where content is 'Hello!' but thinking_blocks is a list.
    This mimics the actual production response that returned empty_content.
    """
    msg = MockMessage(
        content="Hello!",
        thinking_blocks=[],
    )
    choice = MockChoice(message=msg)
    result = _extract_choice_text(choice)
    assert result == "Hello!", f"Expected 'Hello!', got {result!r}"
    print("✅  test_empty_content_with_thinking_blocks passed")


def test_content_is_none_falls_back_to_reasoning():
    """When content is None, fallback to reasoning_content."""
    msg = MockMessage(content=None, reasoning_content="Some reasoning")
    choice = MockChoice(message=msg)
    result = _extract_choice_text(choice)
    assert result == "Some reasoning", f"Expected reasoning, got {result!r}"
    print("✅  test_content_is_none_falls_back_to_reasoning passed")


def test_truly_empty_response():
    """All fields are None/empty — should return None."""
    msg = MockMessage(content=None, reasoning_content=None)
    choice = MockChoice(message=msg)
    result = _extract_choice_text(choice)
    assert result is None, f"Expected None, got {result!r}"
    print("✅  test_truly_empty_response passed")


def test_content_is_list_of_dicts():
    """Gemini can return content as a list of parts, e.g. [{'text': 'Hi'}]."""
    msg = MockMessage(content=[{"text": "Hi from list"}])
    choice = MockChoice(message=msg)
    result = _extract_choice_text(choice)
    assert result == "Hi from list", f"Expected 'Hi from list', got {result!r}"
    print("✅  test_content_is_list_of_dicts passed")


def test_thinking_blocks_non_empty_string_content():
    """
    Simulates the actual response that triggered the bug:
    thinking_blocks is a non-empty list AND content is a short string.
    The Message has a `.thinking_blocks` attribute — _extract_text_parts
    may accidentally traverse it instead of `.content` if `content` attr
    check is bypassed.
    """
    class ThinkingBlock:
        def __init__(self):
            self.type = "thinking"
            self.thinking = "internal reasoning..."

    msg = MockMessage(
        content="Hello!",
        thinking_blocks=[ThinkingBlock()],
    )
    choice = MockChoice(message=msg)
    result = _extract_choice_text(choice)
    assert result == "Hello!", f"Expected 'Hello!', got {result!r}"
    print("✅  test_thinking_blocks_non_empty_string_content passed")


def test_extract_text_parts_with_message_obj():
    """
    Unit test _extract_text_parts directly.
    A MockMessage has `.content` and `.thinking_blocks` attributes.
    The function should pick `.content` first via hasattr check.
    """
    msg = MockMessage(content="Direct content")
    parts = _extract_text_parts(msg)
    # Should recurse into msg.text (no attr), then msg.content
    # Since content is "Direct content" (a str), should return it
    assert "Direct content" in parts, f"Parts were: {parts!r}"
    print("✅  test_extract_text_parts_with_message_obj passed")


def test_extract_text_parts_thinking_blocks_not_a_string():
    """
    If thinking_blocks is a list with objects that have a `.text` attr,
    _extract_text_parts should NOT accidentally return that instead of content.
    The message-level function reads .content directly — this tests the
    lower-level function's behavior when passed a thinking_blocks list.
    """
    class ThinkingBlock:
        def __init__(self):
            self.text = "leaked thinking"

    blocks = [ThinkingBlock()]
    parts = _extract_text_parts(blocks)
    # This will pick up .text from ThinkingBlock — that's expected for
    # _extract_text_parts. The key is that _extract_message_text reads
    # message.content FIRST and never passes thinking_blocks to this fn.
    print(f"   (thinking_blocks traversal result: {parts!r})")
    print("✅  test_extract_text_parts_thinking_blocks_not_a_string done (informational)")


# ---------------------------------------------------------------------------
# Run all tests
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    tests = [
        test_plain_string_content,
        test_empty_content_with_thinking_blocks,
        test_content_is_none_falls_back_to_reasoning,
        test_truly_empty_response,
        test_content_is_list_of_dicts,
        test_thinking_blocks_non_empty_string_content,
        test_extract_text_parts_with_message_obj,
        test_extract_text_parts_thinking_blocks_not_a_string,
    ]

    failures = []
    for test in tests:
        try:
            test()
        except AssertionError as e:
            print(f"❌  {test.__name__} FAILED: {e}")
            failures.append(test.__name__)

    print()
    if failures:
        print(f"🔴 {len(failures)} test(s) failed: {failures}")
        sys.exit(1)
    else:
        print(f"🟢 All {len(tests)} tests passed.")
