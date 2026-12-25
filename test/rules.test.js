"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { rules } = require("./browser");

const expected = {
    "D(n)": ".D\\(n\\) { display: none; }",
    "D(n)!": ".D\\(n\\)\\! { display: none !important; }",
    "C(#fff)": ".C\\(\\#fff\\) { color: rgb(255, 255, 255); }",
    "C(--theme)": ".C\\(--theme\\) { color: var(--theme); }",
    "W(50%)": ".W\\(50\\%\\) { width: 50%; }",
    "M(-1.5em)": ".M\\(-1\\.5em\\) { margin: -1.5em; }",
    "M(1px,a)": ".M\\(1px\\,a\\) { margin: 1px auto; }",
    "Trsp(color,width)":
        ".Trsp\\(color\\,width\\) { transition-property: color, width; }",
    "Translate(1px,2px)":
        ".Translate\\(1px\\,2px\\) { transform: translate(1px, 2px); }",
    "Bxsh(0,1px,2px,red)":
        ".Bxsh\\(0\\,1px\\,2px\\,red\\) { box-shadow: red 0px 1px 2px; }",
    "Dropshadow(0,1px,red)":
        ".Dropshadow\\(0\\,1px\\,red\\) { filter: drop-shadow(red 0px 1px); }",
    "Px(1px)": ".Px\\(1px\\) { padding-left: 1px; padding-right: 1px; }",
    "Start(0)": ".Start\\(0\\) { left: 0px; }",
    "C(red):h": ".C\\(red\\)\\:h:hover { color: red; }",
    "C(red):hover": ".C\\(red\\)\\:hover:hover { color: red; }",
    "C(red)::b": ".C\\(red\\)\\:\\:b::before { color: red; }",
    "C(red)::before": ".C\\(red\\)\\:\\:before::before { color: red; }",
    "D(n)--p": "@media print { .D\\(n\\)--p { display: none; } }",
    a_M: null,
    "a_M(1px)": ".a .a_M\\(1px\\) { margin: 1px; }",
    "a>M(1px)": ".a > .a\\>M\\(1px\\) { margin: 1px; }",
    "a+M(1px)": ".a + .a\\+M\\(1px\\) { margin: 1px; }",
    "a~M(1px)": ".a ~ .a\\~M\\(1px\\) { margin: 1px; }",
    "a:h_M(1px)!:f::a--p":
        "@media print { .a:hover .a\\:h_M\\(1px\\)\\!\\:f\\:\\:a--p:focus::after { margin: 1px !important; } }"
};

test("generates rules", async () => {
    const result = await rules(Object.keys(expected));

    assert.deepEqual(result.errors, []);
    assert.deepEqual(
        result.rules,
        Object.values(expected).filter((rule) => rule)
    );
});

test("ignores classes that are not atomic", async () => {
    const result = await rules(["", "btn", "Unknown(1px)", "D(n", "D(n)x"]);

    assert.deepEqual(result, { rules: [], errors: [] });
});

test("a parent's pseudo-class needs a parent", async () => {
    const result = await rules([
        ":h_D(n)",
        ":h>D(n)",
        ":h+D(n)",
        ":h~D(n)",
        ":h||D(n)",
        ":hover_D(n)!:f::b--p",
        "a:h_D(n)",
        "D(n):h"
    ]);

    assert.deepEqual(result, {
        rules: [
            ".a:hover .a\\:h_D\\(n\\) { display: none; }",
            ".D\\(n\\)\\:h:hover { display: none; }"
        ],
        errors: []
    });
});

test("an unknown at-rule does not make a rule", async () => {
    const result = await rules([
        "D(n)--nosuch",
        "D(n)--media",
        "D(n)--toString",
        "D(n)--p"
    ]);

    assert.deepEqual(result, {
        rules: ["@media print { .D\\(n\\)--p { display: none; } }"],
        errors: []
    });
});

test("values that are not supported do not leave empty rules", async () => {
    const result = await rules(
        [
            "D(asdf)",
            "Pt(1px)",
            "D(asdf)--p",
            "D(n)::nope--p",
            "D(asdf):h",
            "P(1px)",
            // The browser can't know if a variable is valid
            "D(--asdf)",
            // Only one of the two properties is supported
            "Tfc(red)",
            "Braces",
            "Empty"
        ],
        {
            sorted: true,
            head: `<script>acssLiveConfig = { classes: {
                Braces: ['content:"{}"'],
                Empty: ["--empty:"]
            } }</script>`
        }
    );

    assert.deepEqual(result.errors, []);
    assert.deepEqual(
        result.rules.map((rule) => rule.replace(/\\/g, "")),
        [
            ".D(--asdf) { display: var(--asdf); }",
            ".P(1px) { padding: 1px; }",
            ".Pt(1px) { padding-top: 1px; }",
            ".Tfc(red) { -webkit-text-fill-color: red; }",
            '.Braces { content: "{}"; }',
            ".Empty { --empty: ; }"
        ]
    );
});

test("a class name can not add CSS", async () => {
    const attacks = [
        "C(red}body{color:blue)",
        "C(red;display:none)",
        "C(red/*)",
        "C(red*/)",
        "Bgi(url(http://example.com/))",
        'Ff("x)',
        "Ff('x)",
        "C(\\7d)",
        "C(red)\\,body",
        "C(red),body",
        "body{}_C(red)",
        "a[href]_C(red)",
        "*_C(red)",
        "C(red):is(body)",
        "C(red)--@import",
        "@import",
        "C(<!--)",
        "C(\u0000)",
        "C(r\u00e9d)"
    ];
    const result = await rules(attacks);

    assert.deepEqual(result, { rules: [], errors: [] });
});

test("names of inherited properties are not lookups", async () => {
    const result = await rules([
        "constructor(a)",
        "a_constructor",
        "__proto__(a)",
        "toString(a)",
        "C(constructor)",
        "Ff(valueOf)",
        "D(n):toString",
        "D(n)::toString",
        "C(red)"
    ]);

    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.rules, [
        ".Ff\\(valueOf\\) { font-family: valueOf; }",
        ".C\\(red\\) { color: red; }"
    ]);
});

test("invalid selectors do not stop other classes", async () => {
    const result = await rules(["D(n):nope", "D(n)::x--p D(n):fi", "D(b)"]);

    assert.deepEqual(result.errors, []);
    assert.equal(result.rules.at(-1), ".D\\(b\\) { display: block; }");
});

test("escapes a leading digit in the parent", async () => {
    assert.deepEqual(await rules(["2x_D(n)", "-1>D(n)"]), {
        rules: [
            ".\\32 x .\\32 x_D\\(n\\) { display: none; }",
            ".-\\31 > .-\\31 \\>D\\(n\\) { display: none; }"
        ],
        errors: []
    });
});

test("replaces $s, $e and $_ only in declarations", async () => {
    const result = await rules(["Fl($s)", "Fl($e)", "Ff(a,$_)"]);

    assert.deepEqual(result, {
        rules: [
            ".Fl\\(\\$s\\) { float: left; }",
            ".Fl\\(\\$e\\) { float: right; }"
        ],
        errors: []
    });
});

test("skips declarations that need a value when there is none", async () => {
    const result = await rules(["Ff", "Blur", "Bd1", "box"], {
        head: `<script>acssLiveConfig = { classes: {
            box: ["border-style:solid;border-width"]
        } }</script>`
    });

    assert.deepEqual(result.errors, []);
    assert.equal(result.rules.length, 2);
    assert.match(result.rules[0], /^\.Bd1 \{ border-width: 1px;/);
    assert.equal(result.rules[1], ".box { border-style: solid; }");
});

test("corrected property names and values", async () => {
    const result = await rules([
        "Fk(n)",
        "Fvl(n)",
        "Tfc(red)",
        "Pe(bb)",
        "Wm(vlr)",
        "Wm(vrl)",
        "List(ti)",
        "List(ma)",
        "List(gur)"
    ]);

    assert.deepEqual(
        result.rules.map((rule) => rule.replace(/^.*\{ (.*) \}$/, "$1")),
        [
            "font-kerning: none;",
            "font-variant-ligatures: none;",
            "-webkit-text-fill-color: red;",
            "pointer-events: bounding-box;",
            "writing-mode: vertical-lr;",
            "writing-mode: vertical-rl;",
            "list-style-type: tibetan;",
            "list-style-type: malayalam;",
            "list-style-type: gurmukhi;"
        ]
    );
});

test("uses the configuration", async () => {
    const result = await rules(
        ["Start(0)", "Bdendrs(1px)", "C(brand)", "C(accent)", "Card", "D(n)--w"],
        {
            head: `<script>acssLiveConfig = {
                settings: { rightToLeft: true, namespace: "#app " },
                values: { brand: "#123456" },
                color: { accent: "red" },
                classes: { Card: ["border-radius: 4px; padding: 1px"] },
                atRules: { w: "@media (min-width: 9px)" }
            }</script>`
        }
    );

    assert.deepEqual(result, {
        rules: [
            "#app .Start\\(0\\) { right: 0px; }",
            "#app .Bdendrs\\(1px\\) { border-top-left-radius: 1px; border-bottom-left-radius: 1px; }",
            "#app .C\\(brand\\) { color: rgb(18, 52, 86); }",
            "#app .C\\(accent\\) { color: red; }",
            "#app .Card { border-radius: 4px; padding: 1px; }",
            "@media (min-width: 9px) { #app .D\\(n\\)--w { display: none; } }"
        ],
        errors: []
    });
});

test("a long class name is handled quickly", async () => {
    const start = Date.now();
    const result = await rules([
        "a".repeat(1e5) + "(",
        `D(${"a,".repeat(5e4)}`,
        `a:${"b".repeat(1e5)}`
    ]);

    assert.deepEqual(result, { rules: [], errors: [] });
    assert.ok(Date.now() - start < 5000);
});
