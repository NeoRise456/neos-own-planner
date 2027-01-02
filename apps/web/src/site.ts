/** What changes: the address, and the versions people download. */
export const SITE = "https://neoplanner.neomaticlabs.com";

export const REPO = "https://github.com/NeoRise456/neos-own-planner";

const file = (tag: string, name: string) => `${REPO}/releases/download/${tag}/${name}`;

/** On each release: the version, and the tag of the release that has the file. */
export const WINDOWS = { version: "0.3.1", url: file("v0.3.1", "NeoPlanner-0.3.1-setup.exe") };
export const ANDROID = { version: "0.2.2", url: file("v0.3.1", "NeoPlanner-android-0.2.2.apk") };
