"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { rules } = require("./browser");

const readme = fs.readFileSync(
    path.join(__dirname, "..", "README.md"),
    "utf8"
);

test("the configuration example works", async () => {
    const head = readme.match(
        /<script>\s*window\.acssLiveConfig[^]*?<\/script>/
    )[0];
    const result = await rules(
        [
            "P(gap)",
            "C(alert)",
            "RoundedBox",
            "AnchorTopEnd",
            "Box(m)",
            "Sans(12px)",
            "Fade(opacity,color)",
            "D(n)--wide"
        ],
        { head }
    );

    assert.deepEqual(result, {
        rules: [
            "#app .P\\(gap\\) { padding: 12px; }",
            "#app .C\\(alert\\) { color: rgb(247, 33, 61); }",
            "#app .RoundedBox { border-radius: 4px; border: 1px solid black; }",
            "#app .AnchorTopEnd { position: absolute; top: 0px; right: 0px; }",
            "#app .Box\\(m\\) { border-style: solid; border-width: 3px; }",
            "#app .Sans\\(12px\\) { font: 12px Arial, sans-serif; }",
            "#app .Fade\\(opacity\\,color\\) { transition-duration: 1s; transition-property: opacity, color; }",
            "@media (min-width: 1600px) { #app .D\\(n\\)--wide { display: none; } }"
        ],
        errors: []
    });
});

test("suggested replacements work", async () => {
    const section = readme.slice(
        readme.indexOf("Similarities and Differences"),
        readme.indexOf("Finally, let's talk about size")
    );
    const names = [...section.matchAll(/`([^`]+)`/g)]
        .flatMap((match) => match[1].split(" "))
        .filter((name) => /^[A-Z][a-z]*\([^.)]+\)$/.test(name))
        .filter((name) => name !== "W(1/2)");
    const result = await rules(names);

    assert.ok(names.length > 15);
    assert.deepEqual(result.errors, []);
    assert.deepEqual(
        result.rules.filter((rule) => rule.includes("{ }")),
        []
    );
    assert.equal(result.rules.length, new Set(names).size);
});
