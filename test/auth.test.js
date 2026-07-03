import { test } from "node:test";
import assert from "node:assert/strict";
import { isLoopback, mcpAuthorized } from "../src/auth.js";

// Minimal Express-like request stub.
function mockReq({ headers = {}, query = {}, remoteAddress = "203.0.113.7" } = {}) {
  const lower = {};
  for (const [k, v] of Object.entries(headers)) lower[k.toLowerCase()] = v;
  return {
    get: (name) => lower[name.toLowerCase()],
    query,
    socket: { remoteAddress },
  };
}

test("isLoopback is true for loopback addresses, false otherwise", () => {
  assert.equal(isLoopback(mockReq({ remoteAddress: "127.0.0.1" })), true);
  assert.equal(isLoopback(mockReq({ remoteAddress: "::1" })), true);
  assert.equal(isLoopback(mockReq({ remoteAddress: "203.0.113.7" })), false);
});

test("with no token configured, only loopback requests are authorized (fail closed)", () => {
  assert.equal(mcpAuthorized(mockReq({ remoteAddress: "127.0.0.1" }), ""), true);
  assert.equal(mcpAuthorized(mockReq({ remoteAddress: "203.0.113.7" }), ""), false);
});

test("with a token, matching headers are authorized", () => {
  assert.equal(mcpAuthorized(mockReq({ headers: { authorization: "Bearer s3cret" } }), "s3cret"), true);
  assert.equal(mcpAuthorized(mockReq({ headers: { "x-api-key": "s3cret" } }), "s3cret"), true);
  assert.equal(mcpAuthorized(mockReq({ headers: { "x-rapport-token": "s3cret" } }), "s3cret"), true);
});

test("query-string tokens are rejected (URLs leak into access logs)", () => {
  assert.equal(mcpAuthorized(mockReq({ query: { token: "s3cret" } }), "s3cret"), false);
});

test("wrong or missing secret is rejected even from loopback", () => {
  assert.equal(mcpAuthorized(mockReq({ headers: { authorization: "Bearer nope" }, remoteAddress: "127.0.0.1" }), "s3cret"), false);
  assert.equal(mcpAuthorized(mockReq({ remoteAddress: "127.0.0.1" }), "s3cret"), false);
});
