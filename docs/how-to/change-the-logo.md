# Change the logo

The logo is [icons/logo.svg](../../icons/logo.svg). Chrome needs PNG files,
so after changing the SVG, draw them again:

```sh
./icons/render.sh
```

Like the tests, it looks for Chrome where macOS puts it; set `CHROME` to
point elsewhere.
