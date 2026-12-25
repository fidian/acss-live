"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { test } = require("node:test");
const { file, run, source } = require("./browser");

// Functions below run in the page, so they can't share helpers.

test("styles elements that exist, are added or are changed", async () => {
    const { result, errors } = await run(
        `<p id="a" class="C(red)"><b class="Op(0.5)"></b></p>`,
        async () => {
            const tick = () => new Promise((resolve) => setTimeout(resolve));
            const style = (selector) =>
                getComputedStyle(document.querySelector(selector));
            const out = [style("#a").color, style("#a b").opacity];

            document.body.insertAdjacentHTML(
                "beforeend",
                `text<!-- comment --><div><svg><g class="Op(0.25)"/></svg></div>`
            );
            await tick();
            out.push(style("g").opacity);

            document.querySelector("#a").className = "C(blue)";
            await tick();
            out.push(style("#a").color);

            // Removed before the observer runs, then used again
            const late = document.createElement("i");
            late.className = "Op(0.75)";
            document.body.append(late);
            late.remove();
            await tick();
            document.body.append(late);
            await tick();
            out.push(style("i").opacity);

            return out;
        },
        { late: true }
    );

    assert.deepEqual(errors, []);
    assert.deepEqual(result, [
        "rgb(255, 0, 0)",
        "0.5",
        "0.25",
        "rgb(0, 0, 255)",
        "0.75"
    ]);
});

test("does not repeat rules or loop on its own changes", async () => {
    const { result } = await run("", async () => {
        const tick = () => new Promise((resolve) => setTimeout(resolve, 20));
        let calls = 0;
        const original = CSSStyleSheet.prototype.insertRule;

        CSSStyleSheet.prototype.insertRule = function (rule) {
            calls += 1;

            return original.call(this, rule);
        };
        document.body.innerHTML = `<p class="D(b)"></p><p class="D(b)"></p>`;
        await tick();
        document.body.innerHTML += `<p class="D(b)"></p>`;
        await tick();

        return [calls, document.adoptedStyleSheets.length];
    });

    assert.deepEqual(result, [1, 1]);
});

test("styles open and closed shadow roots", async () => {
    const { result, errors } = await run(
        `<p id="open"></p><p id="closed"></p>`,
        async () => {
            const out = [];

            for (const mode of ["open", "closed"]) {
                const root = document
                    .querySelector("#" + mode)
                    .attachShadow({ mode });

                root.innerHTML = `<b class="Op(0.5)"></b>`;
                await new Promise((resolve) => setTimeout(resolve));
                out.push(getComputedStyle(root.firstChild).opacity);
            }

            return out;
        }
    );

    assert.deepEqual(errors, []);
    assert.deepEqual(result, ["0.5", "0.5"]);
});

test("styles a declarative shadow root that is attached again", async () => {
    const { result } = await run(
        `<p><template shadowrootmode="open"><i></i></template></p>`,
        async () => {
            const root = document
                .querySelector("p")
                .attachShadow({ mode: "open" });

            root.innerHTML = `<b class="Op(0.5)"></b>`;
            await new Promise((resolve) => setTimeout(resolve));

            return getComputedStyle(root.firstChild).opacity;
        }
    );

    assert.equal(result, "0.5");
});

test("survives adoptedStyleSheets being replaced, like Lit does", async () => {
    const { result } = await run("<p></p>", async () => {
        const root = document.querySelector("p").attachShadow({ mode: "open" });

        root.adoptedStyleSheets = [new CSSStyleSheet()];
        root.innerHTML = `<b class="Op(0.5)"></b>`;
        await new Promise((resolve) => setTimeout(resolve));

        return [
            getComputedStyle(root.firstChild).opacity,
            root.adoptedStyleSheets.length
        ];
    });

    assert.deepEqual(result, ["0.5", 2]);
});

test("attachShadow works in other documents", async () => {
    const { result } = await run("", () => {
        const other = new DOMParser().parseFromString("<p></p>", "text/html");
        const root = other.querySelector("p").attachShadow({ mode: "open" });

        return root instanceof ShadowRoot;
    });

    assert.equal(result, true);
});

test("form controls can not hide DOM properties", async () => {
    const { result, errors } = await run("", async () => {
        document.body.innerHTML = `
            <form class="Op(0.5)">
                <input name="children"><input name="classList">
                <input name="nodeType"><b class="Op(0.25)"></b>
            </form>`;
        await new Promise((resolve) => setTimeout(resolve));
        // The form is the added node here
        document.body.append(document.querySelector("form"));
        await new Promise((resolve) => setTimeout(resolve));

        return [...document.querySelectorAll("form, form b")].map(
            (element) => getComputedStyle(element).opacity
        );
    });

    assert.deepEqual(errors, []);
    assert.deepEqual(result, ["0.5", "0.25"]);
});

test("styles elements created by an iframe", async () => {
    const { result } = await run("<iframe></iframe>", async () => {
        const element = document
            .querySelector("iframe")
            .contentDocument.createElement("b");

        element.className = "Op(0.5)";
        document.body.append(element);
        await new Promise((resolve) => setTimeout(resolve));

        return getComputedStyle(element).opacity;
    });

    assert.equal(result, "0.5");
});

test("works with a strict Content-Security-Policy", async () => {
    const { result, errors } = await run(
        `<p class="Op(0.5)"></p>`,
        async () => {
            await new Promise((resolve) => setTimeout(resolve));

            return getComputedStyle(document.querySelector("p")).opacity;
        },
        {
            csp: "default-src 'none'; script-src 'self'; require-trusted-types-for 'script'"
        }
    );

    assert.deepEqual(errors, []);
    assert.equal(result, "0.5");
});

test("time is not quadratic with many elements", async () => {
    const { result } = await run("", async () => {
        const time = async (count) => {
            const holder = document.createElement("div");

            holder.innerHTML = "<i></i>".repeat(count);

            const start = performance.now();

            document.body.append(holder);
            await new Promise((resolve) => setTimeout(resolve));

            return performance.now() - start;
        };

        await time(1000);

        return time(100000);
    });

    // Took 7 seconds when quadratic
    assert.ok(result < 2000, `${result}ms`);
});

test("can be loaded without a DOM", () => {
    execFileSync(process.execPath, [file]);
});

test(
    "logs when debugging and reports timings",
    { skip: !source.includes("DEBUG_START") },
    async () => {
        const { result, errors } = await run(
            `<p id="x" class="D(n) D( Nope D(n):nope Ff D(n)--nope"></p>`,
            async () => {
                document.querySelector("p").attachShadow({ mode: "open" });
                await new Promise((resolve) => setTimeout(resolve, 50));

                return { logs: window.logs, timings: window.timings };
            },
            {
                head: `<script>
                    acssLiveConfig = { settings: { debug: true, timing: true } };
                    logs = [];
                    console.log = (...args) => logs.push(args.join(" "));
                    addEventListener("message", (event) => {
                        timings = Object.keys(event.data.timerTotals);
                    });
                </script>`
            }
        );
        const logs = result.logs.join("\n");

        assert.deepEqual(errors, []);
        assert.match(logs, /Process element: P#x\.D\(n\)/);
        assert.match(logs, /Add rule: \.D\\\(n\\\)\{display:none\}/);
        assert.match(logs, /Did not match pattern/);
        assert.match(logs, /No class matches: Nope/);
        assert.match(logs, /Needs a value: Ff/);
        assert.match(logs, /No at-rule matches: nope/);
        assert.match(logs, /Rejected by browser: SyntaxError/);
        assert.ok(result.timings.includes("ACSS-SETUP"));
    }
);
