# Update the screenshots

## Notifications

The notifications screenshots in [docs/images](../images) are drawn by a
script, from a copy of GitHub's notifications page with made-up people,
repositories and titles. No real account is used, so no personal data can
end up in them.

```sh
python3 docs/images/make.py
```

It writes `notifications-before.png` (GitHub as is) and
`notifications-after.png` (with the notification tweaks). It needs Chrome
(set `CHROME` to point elsewhere) and internet access, for GitHub's CSS and
icons.

- To change the rows, edit `GROUPS` in [make.py](../images/make.py), and
  what happened on each in [fake-api.js](../images/fake-api.js).
- When the screenshots come out unstyled, GitHub has renamed its CSS files.
  Copy the new names from the `<link rel="stylesheet">` tags of a
  notifications page into `CSS` in `make.py`.

## Rich diff

```sh
node docs/images/rich-diff.mjs
```

It opens a public pull request of this repository in headless Chrome
(logged out), loads the diff tweaks into the page, and writes
`rich-diff-before.png` and `rich-diff-after.png`. In the after picture the
first changed block is hovered, so its comment **+** shows. Only the
changed file is in the picture, so no names or avatars. It needs Node 22
or newer and Chrome. Set `PAGE` and `FILE` to use another pull request and
file.

Check the new pictures before you commit them: nothing personal may be in
them.
