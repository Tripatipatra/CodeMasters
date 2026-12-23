const path = require("path");

const databaseDir = __dirname;

module.exports = {
  databaseDir,
  localUserDbFile: path.join(databaseDir, "data", "userdb.local.json"),
  legacyUserDbFile: path.join(databaseDir, "data", "userdb.json")
};
