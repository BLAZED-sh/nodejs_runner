const RUNNER_HTTP_MODULE = require("http");
const RUNNER_NET_MODULE = require("net");

const BLAZED_RUNNER_PORT = process.env.BLAZED_RUNNER_PORT
  ? parseInt(process.env.BLAZED_RUNNER_PORT)
  : 42069;

// Set by the platform: a host socket this runner dials to wait for its script.
// Without it the script is POSTed to the HTTP server instead (older platforms).
const BLAZED_JOB_SOCKET = process.env.BLAZED_JOB_SOCKET;

let BLAZED_RUNNER_WAITING = false;
let BLAZED_RUNNER_STARTED = false;

function BLAZED_RUNNER_EVAL(SCRIPT) {
  // Unref the server so it no longer keeps the event loop alive.
  // The server still responds to healthchecks, but once the eval'd
  // code's async work drains, Node will exit naturally.
  BLAZED_RUNNER_SERVER.unref();

  // Run with source-map url
  eval(SCRIPT + "//# sourceURL=script.js");
}

const BLAZED_RUNNER_SERVER = RUNNER_HTTP_MODULE.createServer(
  function(REQUEST, RESPONSE) {
    if (REQUEST.url !== "/") {
      RESPONSE.write("404");
      RESPONSE.end();
      return;
    }

    if (REQUEST.method === "GET") {
      // Healthy means a script can be delivered right now.
      if (BLAZED_JOB_SOCKET && !BLAZED_RUNNER_WAITING && !BLAZED_RUNNER_STARTED) {
        RESPONSE.statusCode = 503;
        RESPONSE.write("not connected");
        RESPONSE.end();
        return;
      }
      RESPONSE.write("ok");
      RESPONSE.end();
      return;
    }

    if (BLAZED_JOB_SOCKET) {
      RESPONSE.statusCode = 405;
      RESPONSE.end();
      return;
    }

    let BODY = "";
    REQUEST.on("readable", function() {
      // Skip null
      const DATA = REQUEST.read();
      if (DATA === null) {
        return;
      }
      BODY += DATA;
    });
    REQUEST.on("end", function() {
      const JSON_BODY = JSON.parse(BODY);
      const SCRIPT = JSON_BODY.code;
      RESPONSE.write(`{"status": "success", "time": ${+new Date()}}`);
      RESPONSE.end();

      BLAZED_RUNNER_EVAL(SCRIPT);
    });
  },
);

// Wait on the host socket for one line of JSON ({"scriptId", "code"}),
// acknowledge it with a line and run it. Nothing connects to the runner.
function BLAZED_RUNNER_PULL() {
  const SOCKET = RUNNER_NET_MODULE.connect(BLAZED_JOB_SOCKET);
  let BUFFER = "";

  SOCKET.setEncoding("utf8");
  SOCKET.on("connect", function() {
    BLAZED_RUNNER_WAITING = true;
  });
  SOCKET.on("data", function(DATA) {
    if (BLAZED_RUNNER_STARTED) {
      return;
    }
    BUFFER += DATA;
    const END = BUFFER.indexOf("\n");
    if (END === -1) {
      return;
    }

    let SCRIPT;
    try {
      SCRIPT = JSON.parse(BUFFER.slice(0, END)).code;
      if (typeof SCRIPT !== "string") {
        throw new Error("no code in the job");
      }
    } catch (ERROR) {
      SOCKET.end(JSON.stringify({ error: String(ERROR.message) }) + "\n");
      process.exitCode = 1;
      BLAZED_RUNNER_STARTED = true;
      BLAZED_RUNNER_SERVER.close();
      return;
    }

    BLAZED_RUNNER_STARTED = true;
    BUFFER = "";
    SOCKET.end(`{"status": "success", "time": ${+new Date()}}\n`);

    BLAZED_RUNNER_EVAL(SCRIPT);
  });
  SOCKET.on("error", function() {});
  SOCKET.on("close", function() {
    BLAZED_RUNNER_WAITING = false;
    // The host side restarted, or is not up yet.
    if (!BLAZED_RUNNER_STARTED) {
      setTimeout(BLAZED_RUNNER_PULL, 1000);
    }
  });
}

if (BLAZED_JOB_SOCKET) {
  // Health only; scripts arrive over the socket.
  BLAZED_RUNNER_SERVER.listen(BLAZED_RUNNER_PORT, "127.0.0.1");
  BLAZED_RUNNER_PULL();
} else {
  BLAZED_RUNNER_SERVER.listen(BLAZED_RUNNER_PORT);
}
