# BLAZED.sh NodeJS Runner
Super simple Docker image that NodeJS `eval()`s the first script handed to it.

## Getting the script

With `BLAZED_JOB_SOCKET` set (the platform sets it), the runner dials that unix
socket and waits. The host sends one line of JSON, `{"scriptId": "...", "code": "..."}`;
the runner answers with one line (`{"status": "success", ...}` or `{"error": "..."}`),
closes the socket and runs the code. Nothing connects to the runner: the HTTP
server listens on 127.0.0.1 only and answers the healthcheck, 200 once the
runner is connected and waiting.

Without it the runner listens on port 42069 and evals the `code` of the first
JSON object POSTed to `/` (platforms from before the job socket).
