# Commit Message Instructions

Write commit messages in English using the Conventional Commits format:

```text
type(scope): concise imperative summary

Optional body explaining why the change was needed.
```

Use a lowercase type and scope. Choose a type that matches the change, such as `feat`, `fix`, `docs`, `refactor`, `test`, `build`, or `chore`. Keep the subject specific, concise, and in the imperative mood. Do not end it with a period.

Add a body when it helps explain the reason or relevant tradeoffs. Wrap body lines to no more than 100 characters. Separate the body from the subject with a blank line. Do not repeat the subject or narrate routine implementation steps.

Do not add a footer unless it carries meaningful metadata, such as a related issue reference. Ensure any footer is separated from the body by a blank line.

Describe only changes that are actually included in the commit. Do not claim tests, checks, or behavior that were not verified. Never include secrets or private data.
