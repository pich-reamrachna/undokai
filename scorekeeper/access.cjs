"use strict";

const { createHash, timingSafeEqual } = require("node:crypto");

module.exports = function verifyPassword(header, password) {
  const encoded = header?.match(/^Basic ([A-Za-z\d+/]+=*)$/i)?.[1];
  if (!encoded) return false;
  const hash = (value) => createHash("sha256").update(value).digest();
  return timingSafeEqual(hash(Buffer.from(encoded, "base64")), hash(`organizer:${password}`));
};
