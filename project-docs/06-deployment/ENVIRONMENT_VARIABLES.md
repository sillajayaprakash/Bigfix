# Environment Variable Register

Names only; never commit real values.

## API
- `NODE_ENV`
- `PORT`
- `WEB_ORIGIN`
- `API_PUBLIC_URL`
- `MONGODB_URI`
- `REDIS_URL`
- `SESSION_COOKIE_NAME`
- `SESSION_TTL_SECONDS`
- `SESSION_TOKEN_PEPPER` (if used for token hashing)
- `AWS_REGION`
- `AWS_S3_BUCKET`
- `OPENAI_API_KEY`
- `OPENAI_MODEL`
- `EMAIL_PROVIDER_API_KEY`
- `EMAIL_FROM`
- `LOG_LEVEL`

## Web
- `NEXT_PUBLIC_API_BASE_URL`
- `NEXT_PUBLIC_SOCKET_URL`

Only values intentionally safe for browser exposure may use the `NEXT_PUBLIC_` prefix. Never put secrets there.

## Rules
- Maintain `.env.example` with placeholders.
- Validate configuration at startup.
- Keep local `.env` files untracked.
- Use AWS Secrets Manager or equivalent for production.
- Rotate compromised credentials immediately.
