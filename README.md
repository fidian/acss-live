ACSS-Live
=========

This is an in-browser implementation of Atomic CSS. It is about 34k minified and 11k when gzipped, but can handle nearly every CSS property and value. The library relies on evergreen browsers and uses [MutationObserver] to detect element changes where new CSS classes may be needed. It works even into shadow DOMs, in case you are writing custom elements.

The project was inspired by [acss-browser] - a discussion of differences is included later.

To know more about the CSS properties supported, read the [full listing of supported properties and values](CSS.md).


Usage
-----

Add this in your `<head>` of your document, then you're done. Use the minified version - it is faster and smaller because debugging and timing code is removed from the build. Using the bloated, unminified version is best when diagnosing issues or improving the library.

    <!-- Place this in your document's head. Make sure to include it before
         any custom elements that use closed shadow roots are created. -->
    <script src="https://cdn.jsdelivr.net/npm/@fidian/acss-live/acss-live.min.js"></script>

Or install it with npm and import it once, before any custom elements with closed shadow roots are created. Importing it without a DOM, such as when rendering on a server, does nothing.

    npm install @fidian/acss-live

    import "@fidian/acss-live/acss-live.min.js";

Now you can use Atomic CSS within your element's class lists. Configuration is entirely optional and often unnecessary.

    <h1 class="C(red)">Heading in red</h1>

That was easy. How about some borders?
    
    <div class="Bgc(lightblue) Bdw(1px) Bds(s) Bdrs(1em) P(1em) M(1em)"> ... </div>

Fantastic! What about theming? Well, this is much more fun when you set up variables in CSS. Imagine you have variables defined in your stylesheet.

    :root {
        --buttonBackground: blue;
    }

Reference any variable in the Atomic CSS.

    <button class="Bgc(--buttonBackground)">A themed button</button>

The library scans class names for all elements (including ones in closed shadow roots) and will generate a single stylesheet with all of the rules. These rules apply automatically in a trivial amount of time, then the document is watched for attribute changes. Adding new elements or changing an element's class list will be noticed and styles will be generated almost instantly. Duplicate styles aren't added to the generated stylesheet.


Examples
--------

Unless you are serving this README locally, most likely these links will show you the HTML source. Try cloning the repository and check them out to really see what's going on.

* [Demo](examples/demo.html) - Lots of colors, styling, a spinner, two web components, and even a mocked-up version of Clippy.
* [Late Loading Flicker](examples/late-loading-flicker.html) - Shows off a flicker that can happen when JavaScript is loaded late or asynchronously. It's only about a tenth of a second, but that can be unacceptable and moving the JavaScript to the `<head>` and loading it synchronously may also be unacceptable.
* [Late Loading Hide](examples/late-loading-hide.html) - Demonstration of a technique to hide the body content until ACSS-Live has loaded.
* [Timings](examples/timings.html) - Loads the demo page in an iframe, lets it render, then reloads it repeatedly. When done, reports on the amount of time different pieces of code took. This is used to see how fast the library is and to determine if there are alternate ways to make it load or run faster.


Why Do This?
------------

1. Atomic CSS is great because you reduce the total amount of CSS. All CSS is used and no CSS is left behind, unused.
2. The styling is attached to the elements, making maintenance significantly easier. No more worrying about breaking styles by changing DOM structure. CSS is less brittle.
3. It is less work than adding a CSS preprocessor to get similar functionality. It's also difficult when trying to tie Atomic CSS generation into a framework such as Angular, Mithril, or React.
3. There's no penalty or measurable performance impact from having the browser add the classes at render time. Want to prove this yourself? Modify `examples/demo.html` to include as much content as you'd like. Then check out `examples/timings.html` to see how little impact there is when building CSS classes on the fly.
4. The total amount of code is small, easy to extend, and ends up being roughly the same size (or smaller) as the CSS you're replacing. The minified library is about 34k uncompressed. Any reasonably large application already has more CSS than that.


What is Supported
-----------------

Everything from [Atomic CSS Reference](https://acss.io/reference.html), including a parent selector, parent pseudoclass, descendant selector, atomic class, parameters, pseudoclass, pseudoelement, and at-rule. Any exceptions are called out farther below. Also, almost everything related to CSS from [Emmet](https://docs.emmet.io/cheat-sheet/) is included.

A parent pseudoclass needs a parent: `box:h_D(n)` hides the element when the parent with the class `box` is hovered. Without the parent, `:h_D(n)` does not make a rule. Use `D(n):h` to hide the element when it is hovered itself.

There are potentially changes to some of the selectors and values. This was done intentionally for consistency throughout.


Troubleshooting
---------------

First, it's most likely that your CSS class is not being generated due to invalid syntax. Check [CSS.md](CSS.md) for syntax, supported rules, and supported value shorthands.

If that does not help and you need more information, try these steps:

1. Use the non-minified build to allow debugging and timing to work.
2. Enable `debug: true` in your `acssLiveConfig` - see below or look at the debugging example.
3. Search the console messages for the CSS rules you expected to have added.
4. Remember to switch back to the minified build. It's noticeably faster.

If you see the rule in the console during step 3, then the browser was instructed to add it. When you inspect the target element and it still does not have the class, then the browser found the rule to be invalid. For instance `D(asdf)` would get changed into the CSS rule `.D\(asdf\) { display: asdf }`, but the browser will silently reject it. When inspecting the element, you may only see that the class was defined and no rules were included. If this happens to you, *please look at the generated CSS in the console* and confirm the values are correctly spelled and that they work if you were to copy and paste the CSS definition into a `<style>` tag.


Configuring (Probably Unnecessary)
----------------------------------

Set a global `acssLiveConfig` object before loading the library. Everything is optional and is merged with the defaults, so only include what you need to change.

    <script>
    window.acssLiveConfig = {
        settings: {
            // Log to the console what is happening and how long it takes.
            // These only work with acss-live.js, not acss-live.min.js.
            debug: false,
            timing: false,

            // Set to true when your language starts on the right. This swaps
            // "start" and "end".
            rightToLeft: false,

            // Added before every selector, to raise the specificity or to
            // only style what is inside an element. "#app " makes "D(b)"
            // generate "#app .D\(b\)". Note the trailing space. Elements in
            // shadow roots will not match a namespace outside of them.
            namespace: "#app "
        },

        // Shorthand for any property: P(gap). CSS variables are often better
        // because they allow theming: P(--gap)
        values: {
            gap: "12px"
        },

        // Shorthand for any property that uses a color: C(alert) Bgc(gray1)
        color: {
            alert: "#f7213d",
            gray1: "#ededff"
        },

        classes: {
            // No parameters: "RoundedBox"
            RoundedBox: ["border-radius:4px;border:1px solid black"],

            // $s and $e are "left" and "right", or the other way around with
            // rightToLeft: "AnchorTopEnd"
            AnchorTopEnd: ["position:absolute;top:0;$e:0"],

            // Properties without a value get the parameters. The rest of the
            // list has lookup tables: either objects or names of tables, like
            // "color". "Box(m)" and "Box(9px)" both work.
            Box: [
                "border-style:solid;border-width",
                { s: "1px", m: "3px", l: "5px" }
            ],

            // $_ is replaced with the parameters separated by spaces and $,
            // is replaced with them separated by commas: "Sans(12px)" and
            // "Fade(opacity,color)"
            Sans: ["font:$_ Arial,sans-serif"],
            Fade: ["transition-duration:1s;transition-property:$,"]
        },

        // Media queries and other at-rules: "D(n)--wide". Names that are
        // not listed here or in CSS.md do not make a rule.
        atRules: {
            wide: "@media (min-width:1600px)"
        }
    };
    </script>
    <script src="https://cdn.jsdelivr.net/npm/@fidian/acss-live/acss-live.min.js"></script>


Stopping
--------

Call `acssLive.disconnect()` to stop watching the page and all shadow roots, such as when removing a widget or cleaning up after a test.

    window.acssLive.disconnect();

* Styles that were already made stay and keep working. No new ones are made.
* Shadow roots that are attached afterwards are not styled at all.
* `attachShadow()` stays patched, because other code could have patched it later. It only calls the original.
* It can't be started again, other than by loading the library again.


Things to Know
--------------

* **Order:** it does not matter which class is seen first or how the classes are ordered in the `class` attribute. When classes set the same property with the same specificity, the winner is decided like Atomizer does:
    1. Media queries win over rules without one: `D(n) D(b)--s` is visible on small screens. Narrower default sizes win over wider ones, then come color schemes, then print, then your own `atRules` in the order they are listed.
    2. Specific properties win over shorthands: `P(10px) Pt(0)` has no padding at the top. For borders, sides are before colors, then styles, then widths. Your own `classes` win over the ones in the library.
    3. Then `:link`, `:visited`, `:focus`, `:hover` and `:active` win in that order, and all of them over other pseudo-classes.
    4. For the same property, the last class name when sorted wins: `C(red)` over `C(blue)`. Avoid this one.

    Use `!` when you need another order.
* **Untrusted markup:** class names can only make rules for elements that have that class. They can't add other selectors, `url()` or at-rules. Whoever controls class names can still restyle their own elements, such as covering the page with `Pos(f)`, so sanitize classes if that is a problem.
* **Content Security Policy:** no `unsafe-inline` or `unsafe-eval` is needed. The library uses a constructed stylesheet.
* **Memory:** rules are never removed. For values that change constantly, such as positions when dragging, use inline styles or CSS variables.
* **Shadow DOM:** open and closed roots are found when `attachShadow()` is called. Open roots that exist already are found too, including nested ones: `<template shadowrootmode="open">` and roots attached before loading the library. Closed roots can only be found when the library is loaded before they are attached.
* **Browsers:** Chrome 99, Edge 99, Firefox 101, Safari 16.4 or newer.


Similarities and Differences vs Atomizer
----------------------------------------

First off, I think [Atomizer] is a fantastic tool. I don't want to downplay the work that team has produced. [acss-browser] is built off of Atomizer and is a fun experiment but is quite heavy for what it provides.

This tool follows the same shorthand as [Atomizer] and [acss-browser] with a few trade-offs:

* Colors are used as written. For opacity, use `#rrggbbaa` or `#rgba` instead of `#rgb.5`.
* Fractions are not calculated. Use `W(50%)` instead of `W(1/2)`.
* Some values have different names, such as `Jc(spb)` for `space-between`, `Bgc(tr)` for `transparent`, `Bgr(nre)` for `no-repeat` and `Ff(ssf)` for `sans-serif`. See [CSS.md](CSS.md).
* Atomizer's `Bd` helper (not `Bd(...)` rule) is renamed to `Bd1` to not conflict with `Bd`.
* Helpers can get arguments, but they get ignored. Extra arguments can be passed to rules and they are likewise ignored. This isn't a syntax checker.
* Does not consolidate styles in the same way as Atomizer. This will generate one rule per class instead of trying to minify the generated CSS.
* Changed all classes to have a single capital letter first followed by all lowercase. CSS in the browser is case-insensitive and the capital letter just helps make sure that you meant to use Atomic CSS.
* Removed deprecated flex rules (ones starting with `Fl`) and kept only the ones starting `Fx`.
* Dropped many CSS properties because they aren't supported by browsers.
* Fixed `Matrix3d` and `Rotate3d` to use the 3D transforms instead of 2D.
* Colors and other properties are not restricted to a list. This may be good or bad, depending on how you see it.
* Old IE hacks (star hacks and `zoom: 1` rules) are removed.
* Removed combined values for `Bgp`. Use commas instead of underlines.
* Renamed border classes to use `1` at the end, like `Bdstart1` for consistency and to not conflict because CSS is case-insensitive.
* Removed various complex rules, combined styles, and hacks. Use these or add them to your site's CSS:
    * `Cf` (clearfix) - Use `D(fr)` on the container or `Cl(b)` on the next element.
    * `Ell` - Use `Ov(h) Tov(e) Whs(nw)`.
    * `Hidden` - Use the [`hidden` HTML attribute](https://caniuse.com/hidden) or your own class for screen readers.
    * `IbBox` - Use `D(ib) Va(top)`.
    * `LineClamp` - Add your own CSS with `-webkit-line-clamp`.
    * `Row` - Use `Cl(b) D(ib) Va(top) W(100%) Bxz(bb)`.
    * `StretchedBox` - Use `Pos(a) T(0) B(0) Start(0) End(0)`.
    * `BfcHack` - Use `D(fr)`.

Finally, let's talk about size. This project's code is pretty large for a simple library - about 80k of source. Thankfully it shrinks well using about 34k minified and about 11k compressed. Compare this to [acss-browser]'s nearly 800k of source and just under 200k minified. This size comes with a price, and the biggest is that style parameters are not validated in any way. If you type it, the rule will be added. A few of the differences listed above also cut the size down. Any helper or rule can take any number of parameters and this library won't validate that you have the right amount. Also, since this targets the browser instead of attempting to write out a minified CSS file, the code generator doesn't need to combine rules to make the output smaller.

Even with the above considerations, there are a couple things that I believe are better.

* Breakpoints are renamed as `atRules` because they are media queries or other at-rules according to the CSS spec. More than just breakpoints can be used, such as `--p` at the end of a rule to enable it only for print.
* The list of colors is split out to a separate list. Adding colors as `color` configuration property instead of mandating custom values is now possible, though you may wish to use CSS variables (eg. `C(--errorRed)`) for an easier way to set a palette.
* Defining new classes has less boilerplate and can use multiple lookup tables.
* Color codes with opacity, such as `#00112233` (in "#rrggbbaa" format) are allowed.
* Added support for `D(g)`, producing `display: grid`, plus added CSS support for the rest of the grid properties.
* Updated the list of properties to more closely match [Emmet](https://docs.emmet.io/cheat-sheet/).
* Added some default media breakpoints (`--s`, `--m`, `--l`, `--d`) for responsive design as well as color scheme detection (`--dk`, `--lt`) and print layout (`--p`).


Upgrading
---------

### Version 3.2

No changes are necessary. Some classes that never worked now do, such as `Bxsh(0,1px,2px,red)` and `Dropshadow(0,1px,red)`. Parameters for those are now separated by spaces; use a comma-separated list of shadows in a CSS variable. Classes that need a parameter, like `Ff`, no longer make a rule without one.

### Version 3

Version 3 allows styling to go into shadow DOMs by linking the stylesheet to each shadow root. No changes are necessary to handle the update, though now all custom elements that use a shadow root could now get more styling. In order for this to work, ACSS-Live needs to be set up and working before any shadow roots are attached.

### Version 2

Version 2 was a major change with nearly doubling the amount of CSS this can handle. Atomic classes were changed, values were changed, `$0` through `$9` were removed, `$_` and `$,` were added, and a fairly thorough scrubbing of all CSS classes was performed. More lookup tables were made, many of which are intentionally mirroring the CSS spec's naming, and now lookup tables can be cascaded.

When upgrading to this version, go through your CSS carefully. There's detailed notes about the changes in [UPGRADING-2.md](UPGRADING-2.md).


Development
-----------

    npm install
    npm run build      # minify and update CSS.md
    npm test           # test both builds, needs Chrome
    npm run coverage


License
-------

[MIT](LICENSE)

[acss-browser]: https://github.com/acss-io/acss-browser
[Atomizer]: https://acss.io/reference.html
[MutationObserver]: https://developer.mozilla.org/en-US/docs/Web/API/MutationObserver
