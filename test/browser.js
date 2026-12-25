"use strict";

// Runs acss-live in a real browser, as it relies on constructed stylesheets,
// shadow roots and the browser's CSS parser. Uses the installed Chrome.
//
// ACSS_FILE  - test another build, such as acss-live.min.js
// COVERAGE   - directory where V8 coverage is written, for c8

const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { after, before } = require("node:test");
const { chromium } = require("playwright-core");

const file = path.resolve(
    process.env.ACSS_FILE || path.join(__dirname, "..", "acss-live.js")
);
const source = fs.readFileSync(file, "utf8");
const origin = "http://acss.test";
const script = `<script src="/acss-live.js"></script>`;
let browser;
let coverageId = 0;

before(async () => {
    browser = await chromium.launch({
        channel: "chrome",
        args: ["--js-flags=--expose-gc"]
    });
});

after(() => browser.close());

/**
 * Load HTML and run a function in the page.
 *
 * options.head: HTML placed before the library, such as configuration.
 * options.late: load the library after the body instead of in the head.
 * options.csp: Content-Security-Policy header.
 * options.slow: more HTML, sent in chunks with a delay before each one.
 */
async function run(body, fn, options = {}) {
    const page = await browser.newPage();
    const errors = [];

    page.on("pageerror", (e) => errors.push(e.message));

    await page.route("**/*", (route) => {
        if (route.request().url().endsWith("/acss-live.js")) {
            return route.fulfill({
                contentType: "text/javascript",
                body: source
            });
        }

        if (options.slow) {
            return route.continue();
        }

        return route.fulfill({
            contentType: "text/html",
            headers: options.csp
                ? { "Content-Security-Policy": options.csp }
                : {},
            body: `<!DOCTYPE html><html><head>${options.head || ""}${
                options.late ? "" : script
            }</head><body>${body}${options.late ? script : ""}</body></html>`
        });
    });

    if (process.env.COVERAGE) {
        await page.coverage.startJSCoverage();
    }

    const server = options.slow && (await serveSlowly(body, options.slow));

    try {
        await page.goto(
            server ? `http://localhost:${server.address().port}` : origin
        );
        const result = await page.evaluate(fn, options.arg);

        // Let mutation observers finish so their errors are reported.
        await page.evaluate(() => new Promise((r) => setTimeout(r)));

        return { result, errors };
    } finally {
        if (process.env.COVERAGE) {
            const entries = await page.coverage.stopJSCoverage();
            const result = entries
                .filter((entry) => entry.url.endsWith("/acss-live.js"))
                .map((entry) => ({
                    scriptId: entry.scriptId,
                    url: pathToFileURL(file).href,
                    functions: entry.functions
                }));

            coverageId += 1;
            fs.mkdirSync(process.env.COVERAGE, { recursive: true });
            fs.writeFileSync(
                path.join(
                    process.env.COVERAGE,
                    `coverage-${process.pid}-${coverageId}.json`
                ),
                JSON.stringify({ result })
            );
        }

        await page.close();
        server?.close();
    }
}

/**
 * Routes can't send a page in chunks, so this needs a real server.
 */
async function serveSlowly(body, chunks) {
    const server = http.createServer(async (request, response) => {
        response.setHeader("Content-Type", "text/html");
        response.write(
            `<!DOCTYPE html><html><head>${script}</head><body>${body}`
        );

        for (const chunk of chunks) {
            await new Promise((resolve) => setTimeout(resolve, 100));
            response.write(chunk);
        }

        response.end();
    });

    await new Promise((resolve) => server.listen(0, "localhost", resolve));

    return server;
}

/**
 * Generate rules for class names. Returns the rules in the order they were
 * found, or as they are in the stylesheet with options.sorted.
 */
async function rules(classNames, options) {
    const { result, errors } = await run(
        "",
        async ({ list, sorted }) => {
            const found = [];
            const original = CSSStyleSheet.prototype.insertRule;

            CSSStyleSheet.prototype.insertRule = function (...args) {
                const index = original.apply(this, args);

                found.push(this.cssRules[index]);

                return index;
            };

            for (const className of list) {
                const element = document.createElement("div");

                element.setAttribute("class", className);
                document.body.append(element);
            }

            await new Promise((resolve) => setTimeout(resolve));

            return (
                sorted
                    ? document.adoptedStyleSheets.flatMap((sheet) => [
                          ...sheet.cssRules
                      ])
                    : found.filter((rule) => rule.parentStyleSheet)
            ).map((rule) => rule.cssText.replace(/\s+/g, " "));
        },
        {
            ...options,
            arg: { list: [].concat(classNames), sorted: options?.sorted }
        }
    );

    return { rules: result, errors };
}

module.exports = { file, rules, run, source };
