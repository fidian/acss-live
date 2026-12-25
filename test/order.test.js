"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { rules, run } = require("./browser");

// The minified build has no readable configuration, but it is the same.
const source = fs.readFileSync(
    path.join(__dirname, "..", "acss-live.js"),
    "utf8"
);
const config = new Function(
    `return ${source.split("var config = ")[1].split(";\n")[0]}`
)();

/**
 * Get computed styles of an element with these classes, once for each order
 * of seeing the classes on the page.
 */
async function styles(className, properties, options = {}) {
    const { result, errors } = await run(
        `<div id="holder" class="box"></div>`,
        async ({ list, properties }) => {
            const tick = () => new Promise((resolve) => setTimeout(resolve));

            for (const name of list) {
                const element = document.createElement("i");

                element.className = name;
                document.body.append(element);
                await tick();
            }

            const element = document.createElement("div");

            element.className = list.join(" ");
            document.querySelector("#holder").append(element);
            await tick();

            const style = getComputedStyle(element);

            return properties.map((name) => style.getPropertyValue(name));
        },
        {
            ...options,
            arg: {
                list: options.reverse
                    ? className.split(" ").reverse()
                    : className.split(" "),
                properties
            }
        }
    );

    assert.deepEqual(errors, []);

    return result.join(" ");
}

const px = (...list) => list.map((n) => `${n}px`).join(" ");
const sides = (prefix, suffix = "") =>
    ["top", "right", "bottom", "left"].map(
        (side) => `${prefix}${side}${suffix}`
    );
const red = "rgb(255, 0, 0)";
const blue = "rgb(0, 0, 255)";

// The browser is 1280px wide
for (const [className, properties, expected] of [
    ["P(10px) Pt(0)", sides("padding-"), px(0, 10, 10, 10)],
    ["P(1px) Px(2px) Pstart(3px)", sides("padding-"), px(1, 2, 1, 3)],
    ["P(1px) Pblk(2px) Pt(3px)", sides("padding-"), px(3, 1, 2, 1)],
    ["Pi(1px) Pl(2px)", sides("padding-"), px(0, 1, 0, 2)],
    ["M(1px) My(2px) Mb(3px)", sides("margin-"), px(2, 1, 3, 1)],
    ["Ov(h) Ovx(s)", ["overflow-x", "overflow-y"], "scroll hidden"],
    ["Bg(red) Bgc(blue)", ["background-color"], blue],
    [
        "Bdrs(1px) Bdtrs(2px) Bdtlrs(3px)",
        [
            "border-top-left-radius",
            "border-top-right-radius",
            "border-bottom-left-radius"
        ],
        px(3, 2, 1)
    ],
    ["Trs(color,1s) Trsdu(2s)", ["transition-duration"], "2s"],
    ["Fx(1) Fxg(2)", ["flex-grow"], "2"],
    ["Fxf(c,w) Fxd(r)", ["flex-direction", "flex-wrap"], "row wrap"],
    ["In(1px) T(2px) B(3px) Pos(a)", ["top", "right", "bottom"], px(2, 1, 3)],
    [
        "Bd(1px,s,red) Bdt(2px,dotted,red)",
        sides("border-", "-width"),
        px(2, 1, 1, 1)
    ],
    ["Bdt(2px,s,red) Bdc(blue)", ["border-top-color"], blue],
    [
        "Bdc(blue) Bdtc(red)",
        sides("border-", "-color"),
        `${red} ${blue} ${blue} ${blue}`
    ],
    [
        "Bd(2px,s,red) Bdx(3px,solid,red) Bdlw(4px)",
        sides("border-", "-width"),
        px(2, 3, 2, 4)
    ],
    ["Bd1 Bdtw(5px)", sides("border-", "-width"), px(5, 1, 1, 1)],
    // Same property, other class: always the same one
    ["C(red) C(blue)", ["color"], red],
    // Media queries win, the narrowest last
    ["Pt(1px) P(2px)--_s", sides("padding-"), px(2, 2, 2, 2)],
    ["Pt(1px)--_sml P(2px)--_s", sides("padding-"), px(1, 2, 2, 2)],
    ["D(n) D(b)--_s", ["display"], "block"],
    // Importance and specificity still come first
    ["P(1px)! Pt(2px)", sides("padding-"), px(1, 1, 1, 1)],
    ["box_P(1px) Pt(2px)", sides("padding-"), px(1, 1, 1, 1)],
    ["box_P(1px) box_Pt(2px)", sides("padding-"), px(2, 1, 1, 1)]
]) {
    test(`the order of seeing classes does not matter: ${className}`, async () => {
        assert.equal(await styles(className, properties), expected);
        assert.equal(
            await styles(className, properties, { reverse: true }),
            expected
        );
    });
}

test("sorts like Atomizer: at-rule, class, pseudo-class, name", async () => {
    const sorted = [
        "P(1px)",
        "P(2px)",
        "P(1px):di",
        "P(1px):li",
        "P(1px):vi",
        "P(1px):f",
        "P(1px):h",
        "P(1px):hover",
        "P(1px):a",
        "Px(1px)",
        "Pt(1px)",
        "a_Pt(1px)",
        "a:h_Pt(1px)",
        "a:a_Pt(1px)",
        "Pt(1px):h",
        "Custom",
        "P(1px)--sml",
        "Pt(1px)--sml",
        "P(1px)--s",
        "P(1px)--p",
        "P(1px)--mine"
    ];
    const options = {
        sorted: true,
        head: `<script>acssLiveConfig = {
            classes: { Custom: ["padding:0"] },
            atRules: { mine: "@media all" }
        }</script>`
    };
    const names = (result) =>
        result.rules.map((rule) =>
            sorted.findLast(
                (name) =>
                    rule
                        .replace(/\\/g, "")
                        .match(new RegExp(`\\.([^ ]*) \\{ p`))[0]
                        .includes(
                            `.${name}${name.match(/\):|Custom/) ? "" : " "}`
                        ) || rule.replace(/\\/g, "").includes(`.${name}:`)
            )
        );

    // Any order gives the same result
    const expected = await rules(sorted, options);

    assert.equal(expected.rules.length, sorted.length);
    assert.deepEqual(names(expected), sorted);

    for (const step of [2, 4, 5, 8, 10]) {
        const list = sorted.map((_, i) => sorted[(i * step) % sorted.length]);

        assert.equal(new Set(list).size, sorted.length);
        assert.deepEqual(await rules(list, options), expected);
    }

    assert.deepEqual(await rules([...sorted].reverse(), options), expected);
});

test("rejected rules do not change the order", async () => {
    const list = ["Pt(1px)", "D(n):nope", "P(1px)", "A(n)::nope", "M(1px)"];
    const { rules: result } = await rules(list, { sorted: true });

    assert.deepEqual(
        result.map((rule) => rule.match(/^\.(\w+)/)[1]),
        ["M", "P", "Pt"]
    );
});

test("shorthands are before the properties they set", async () => {
    const { result } = await run(
        "",
        (classes) => {
            const longhands = classes.map(([name, [definition]]) => {
                const { style } = document.createElement("i");

                for (const declaration of definition.split(";")) {
                    const [property, value] = declaration
                        .replace("$s", "left")
                        .replace("$e", "right")
                        .split(":");

                    style.setProperty(
                        property,
                        !value || value.includes("$") ? "inherit" : value
                    );
                }

                return [name, [...style]];
            });
            const wrong = [];

            longhands.forEach(([name, list], index) => {
                for (const [earlier, part] of longhands.slice(0, index)) {
                    if (
                        part.length &&
                        part.length < list.length &&
                        part.every((property) => list.includes(property))
                    ) {
                        wrong.push(`${name} must be before ${earlier}`);
                    }
                }
            });

            return wrong;
        },
        { arg: Object.entries(config.classes) }
    );

    assert.deepEqual(result, []);
    assert.equal(Object.keys(config.classes)[0], "A");
});

test("the narrowest of the default sizes is last", () => {
    const names = Object.keys(config.atRules);
    // Which of the sizes S, M, L and desktop a media query is for
    const count = (name) => {
        const size = name.replace("_", "").length;

        return name[0] === "_" ? 4 - size : size;
    };
    const counts = names.filter((name) => /^_?s?m?l?$/.test(name)).map(count);

    assert.equal(counts.length, 12);
    assert.deepEqual(
        counts,
        [...counts].sort((a, b) => b - a)
    );
});
