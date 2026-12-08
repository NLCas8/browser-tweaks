# Work through your inbox with Browser Tweaks

In this tutorial you install Browser Tweaks, connect it to GitHub, and
clear your notifications inbox with the keyboard. It takes about ten
minutes. You need Chrome and a GitHub account with some notifications.

## 1. Install the extension

1. Download this repository (Code, Download ZIP) and unpack it.
2. Open `chrome://extensions`, turn on **Developer mode** (top right), click
   **Load unpacked** and pick the unpacked folder.
3. Open [github.com/notifications](https://github.com/notifications).

You now see headings above the list, a line of keys next to "Select all",
and a "Mark merged and closed as done" button.

## 2. Connect it to GitHub

1. Click the extension's toolbar icon. Its options page opens.
2. Create a read-only token as described in
   [create a GitHub token](../how-to/create-a-github-token.md), paste it,
   and click **Save token**.
3. Reload the notifications page.

After a moment, each row gets a short "What's new" list, a colored status
label and the author's avatar.

## 3. Put what needs you first

1. Click GitHub's **Sort by** button, above the list.
2. Pick **Priority**.

Rows with a red label, such as "Review requested", move to the top. Grey
ones, such as "Merged", move to the bottom.

## 4. Clear the inbox with the keyboard

1. Press the Down arrow. The first notification gets a blue outline.
2. Read its "What's new" list and its label. Press **Enter** to open it,
   and go back when you are done.
3. Press **d** to mark it done. It leaves the list, and the outline moves
   to the next one.
4. Press **u**. The notification you just marked done comes back.
5. Press **d** again, then work down the list: **d** for done, **m** to
   unsubscribe from things you do not need to follow, **r** to mark one as
   read without opening it.

## 5. Clean up merged and closed work

Click **Mark merged and closed as done**. Every merged or closed pull
request on the page is marked done at once.

## What next

- Every tweak, label and key is listed in [features](../reference/features.md).
- Turn tweaks on or off on the options page. Reload GitHub to apply.
