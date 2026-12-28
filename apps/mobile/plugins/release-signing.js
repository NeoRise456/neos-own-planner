const { withAppBuildGradle } = require("expo/config-plugins");

/**
 * Signs release builds with the app's own key (docs/MOBILE.md "Installing and updating"). Its place and password
 * come from the user's `~/.gradle/gradle.properties`, never from the repo; without them the build fails, instead of
 * making an app that couldn't be updated later.
 */
module.exports = (config) =>
  withAppBuildGradle(config, (c) => {
    const gradle = c.modResults.contents
      .replace(
        /signingConfigs \{\n/,
        `signingConfigs {
        release {
            storeFile findProperty('NEOPLANNER_STORE_FILE') ? file(NEOPLANNER_STORE_FILE) : null
            storePassword findProperty('NEOPLANNER_STORE_PASSWORD')
            keyAlias 'neoplanner'
            keyPassword findProperty('NEOPLANNER_STORE_PASSWORD')
        }
`,
      )
      .replace(/(\n        release \{\n(?:\s*\/\/.*\n)*\s*signingConfig signingConfigs\.)debug/, "$1release");
    if (!gradle.includes("signingConfig signingConfigs.release")) throw new Error("build.gradle changed: the release signing couldn't be set");
    c.modResults.contents = gradle;
    return c;
  });
