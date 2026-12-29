"use strict";
// The one connection to the remote's integration service, shared by the modules that change an entity.
const uc = require("@unfoldedcircle/integration-api");
module.exports = new uc.IntegrationAPI();
