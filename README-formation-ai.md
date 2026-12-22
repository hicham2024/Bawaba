# Formation AI 2027 — deployment checklist

Draft, not production-ready until Netlify runtime secrets and the private HTML blob are in place. Never commit the course HTML or real credentials to this public repository.

- Routes: /formation-ai/ (learners), /formation-ai/admin/ (owner upload).
- Configure three runtime-only environment variables on production:
  - FORMATION_AI_PASSWORD_HASH: 16-byte salt (hex), colon, scrypt(password, salt, 32) (hex).
  - FORMATION_AI_SESSION_SECRET: 32 random bytes (hex).
  - FORMATION_AI_ADMIN_HASH: SHA-256 of a distinct, randomly generated, high-entropy owner token (hex).
- Use a strong random learner password and a different strong random owner token. Never add either to source, query strings, or client JavaScript.
- Deploy, open the owner route over HTTPS, authenticate and upload the private course HTML. Netlify Blobs store formation-ai-private, key course.html.
- Check unauthenticated GET contains no lesson content; incorrect password stays locked; correct password shows all lessons; logout and expired session lock access; direct anonymous access and no-store/noindex headers. Verify server rate limiting on the real deployment.
- Only then add the link to the public Bawaba navigation.
- Unit tests: node tests/formation-ai.test.mjs. Uses synthetic content; actual Netlify deployment and access must be tested separately.

A shared password is easy to redistribute and not equivalent to individual accounts. Rotate it when needed; changing the password hash invalidates older sessions.
