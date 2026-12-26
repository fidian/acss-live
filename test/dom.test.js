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

        CSSStyleSheet.prototype.insertRule = function (...args) {
            calls += 1;

            return original.apply(this, args);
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

const declarative = `<p><template shadowrootmode="open">
        <b class="Op(0.5)"></b>
        <div><template shadowrootmode="open"><b class="Op(0.25)"></b></template></div>
    </template></p>`;

for (const late of [false, true]) {
    test(`styles declarative shadow roots, ${
        late ? "loaded late" : "loaded in the head"
    }`, async () => {
        const { result, errors } = await run(
            declarative,
            async () => {
                const tick = () =>
                    new Promise((resolve) => setTimeout(resolve));
                const outer = document.querySelector("p").shadowRoot;
                const inner = outer.querySelector("div").shadowRoot;
                const opacity = (root) =>
                    getComputedStyle(root.querySelector("b")).opacity;
                const out = [opacity(outer), opacity(inner)];

                // Is watched too
                inner.querySelector("b").className = "Op(0.75)";
                await tick();
                out.push(opacity(inner));

                return out;
            },
            { late }
        );

        assert.deepEqual(errors, []);
        assert.deepEqual(result, ["0.5", "0.25", "0.75"]);
    });
}

test("styles declarative shadow roots that arrive after the host", async () => {
    const { result, errors } = await run(
        "<p>",
        () => {
            const outer = document.querySelector("p").shadowRoot;
            const inner = outer.querySelector("div").shadowRoot;

            return [outer, inner].map(
                (root) => getComputedStyle(root.querySelector("b")).opacity
            );
        },
        {
            slow: [
                `<template shadowrootmode="open"><b class="Op(0.5)"></b><div>`,
                `<template shadowrootmode="open">`,
                `<b class="Op(0.25)"></b></template></div></template></p>`
            ]
        }
    );

    assert.deepEqual(errors, []);
    assert.deepEqual(result, ["0.5", "0.25"]);
});

test("styles shadow roots attached before loading", async () => {
    const { result, errors } = await run(
        `<x-box></x-box><script>
            customElements.define("x-box", class extends HTMLElement {
                get shadowRoot() { throw new Error("Private"); }
            });
            box = document.querySelector("x-box");
            outer = box.attachShadow({ mode: "open" });
            outer.innerHTML = '<b class="Op(0.5)"></b><p></p><div></div>';
            inner = outer.querySelector("p").attachShadow({ mode: "open" });
            inner.innerHTML = '<b class="Op(0.25)"></b>';
            hidden = outer.querySelector("div").attachShadow({ mode: "closed" });
            hidden.innerHTML = '<b class="Op(0.5)"></b>';
        </script>`,
        () =>
            [window.outer, window.inner, window.hidden].map(
                (root) => getComputedStyle(root.querySelector("b")).opacity
            ),
        { late: true }
    );

    assert.deepEqual(errors, []);
    assert.deepEqual(result, ["0.5", "0.25", "1"]);
});

test("ignores shadow roots that moved to another document", async () => {
    const { result, errors } = await run("<iframe></iframe>", async () => {
        const host = document.createElement("div");

        host.attachShadow({ mode: "open" });
        document.body.append(host);
        document.querySelector("iframe").contentDocument.body.append(host);

        const element = document.createElement("b");

        element.className = "Op(0.5)";
        document.body.append(element);
        await new Promise((resolve) => setTimeout(resolve));

        return getComputedStyle(element).opacity;
    });

    assert.deepEqual(errors, []);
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

test("restores the stylesheet in the root that changed", async () => {
    const { result, errors } = await run("<p></p><p></p>", async () => {
        const tick = () => new Promise((resolve) => setTimeout(resolve));
        const roots = [...document.querySelectorAll("p")].map((element) =>
            element.attachShadow({ mode: "open" })
        );

        await tick();
        roots[0].innerHTML = "<div><b></b></div>";
        roots[1].innerHTML = "<div><b></b></div>";
        await tick();
        roots[0].adoptedStyleSheets = [];

        // The change is on an element that is removed before it is noticed
        const b = roots[0].querySelector("b");

        b.className = "Op(0.5)";
        b.remove();
        roots[1].querySelector("b").className = "Op(0.25)";
        await tick();
        roots[0].append(b);

        return [
            getComputedStyle(b).opacity,
            getComputedStyle(roots[1].querySelector("b")).opacity,
            ...roots.map((root) => root.adoptedStyleSheets.length)
        ];
    });

    assert.deepEqual(errors, []);
    assert.deepEqual(result, ["0.5", "0.25", 1, 1]);
});

test("a new strength level reaches roots not touched in that batch", async () => {
    const { result, errors } = await run("<p></p><p></p><p></p>", async () => {
        const tick = () => new Promise((resolve) => setTimeout(resolve));
        const roots = [...document.querySelectorAll("p")].map((element) =>
            element.attachShadow({ mode: "open" })
        );

        // Every root shares one weak strength level, so each adopts one sheet.
        for (const root of roots) {
            root.innerHTML = `<i class="D(b)"></i>`;
        }

        await tick();
        const before = roots.map((root) => root.adoptedStyleSheets.length);

        // In a single batch, create a brand-new strength level by changing only
        // the first root and the document. The other roots are untouched in
        // this batch but must still receive the new sheet, in order.
        roots[0].querySelector("i").className = "D(b) Op(0.5)";
        document.body.insertAdjacentHTML("beforeend", `<i class="Op(0.5)"></i>`);
        await tick();
        const after = roots.map((root) => root.adoptedStyleSheets.length);

        return { before, after };
    });

    assert.deepEqual(errors, []);
    assert.deepEqual(result.before, [1, 1, 1]);
    assert.deepEqual(result.after, [2, 2, 2]);
});

test("disconnect stops watching and keeps styles", async () => {
    const { result, errors } = await run(
        `<p class="Op(0.5)"></p><div></div><div></div>`,
        async () => {
            const tick = () => new Promise((resolve) => setTimeout(resolve));
            const add = (parent, className) => {
                const element = document.createElement("b");

                element.className = className;
                parent.append(element);

                return element;
            };
            const [host, later] = document.querySelectorAll("div");
            const root = host.attachShadow({ mode: "closed" });
            const before = add(root, "Op(0.25)");

            await tick();

            // Not noticed yet when disconnecting
            const elements = [
                document.querySelector("p"),
                before,
                add(document.body, "Op(0.1)")
            ];

            window.acssLive.disconnect();
            window.acssLive.disconnect();

            const laterRoot = later.attachShadow({ mode: "open" });

            elements.push(
                add(document.body, "Op(0.2)"),
                add(root, "Op(0.3)"),
                add(laterRoot, "Op(0.4)"),
                // Known classes still work where the stylesheet is used
                add(root, "Op(0.5)"),
                add(laterRoot, "Op(0.5)")
            );
            await tick();

            return [
                elements.map((element) => getComputedStyle(element).opacity),
                document.adoptedStyleSheets[0].cssRules.length,
                laterRoot.adoptedStyleSheets.length
            ];
        }
    );

    assert.deepEqual(errors, []);
    assert.deepEqual(result, [
        ["0.5", "0.25", "1", "1", "1", "1", "0.5", "1"],
        2,
        0
    ]);
});

test("does not keep removed shadow roots in memory", async () => {
    const { result } = await run("", async () => {
        const refs = [];

        for (let i = 0; i < 20; i += 1) {
            const host = document.createElement("div");

            document.body.append(host);
            host.attachShadow({ mode: "open" }).innerHTML = "<b></b>";
            refs.push(new WeakRef(host.shadowRoot));
            host.remove();
        }

        for (let i = 0; i < 10; i += 1) {
            await new Promise((resolve) => setTimeout(resolve, 20));
            window.gc();
        }

        return refs.filter((ref) => ref.deref()).length;
    });

    assert.ok(result < 3, `${result} of 20 left`);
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
            `<p id="x" class="D(n) D( Nope D(n):nope Ff D(n)--nope D(asdf)"></p>`,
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
        assert.match(logs, /Not supported: \.D\\\(asdf\\\)/);
        assert.match(logs, /Rejected by browser: SyntaxError/);
        assert.ok(result.timings.includes("ACSS-SETUP"));
    }
);
