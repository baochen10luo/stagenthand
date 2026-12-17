# Phase-01 MemoryArk Production Prep

Scope: `/Users/baochen10luo/PaultoDo/apps/unylearn/memoryArk/phase-01/stories`.

This prep pass only inventories local source folders and existing review outputs. No video render, API call, pipeline file edit, or skill file edit was performed.

## Summary

- Phase-01 story folders found: 14.
- Folders with storybook images: 14/14.
- Folders with current `static-v4-subtitles` review output matched to phase-01 source: 3/14.
- Good next production candidates with both storybook and aifilm image sets and no current v4 match: 7/14.
- Folders needing manual confirmation before production because no aifilm image set was found: 4/14.

## Current v4 Outputs

Matched by checking `outputs/review/memoryark-static-v4-subtitles-latest/*-inputs.json` and requiring the `end_card_image` path to point into `phase-01/stories`.

- `02` `2_王桂心_一個屏東囝仔的故事：山海之間與台北的三十七年旅程` -> `memoryark-pingtung-to-taipei`
- `06` `6_莊永新_阿嬤與金光黨` -> `memoryark-grandma-scam`
- `13` `13_Joan_愛的密碼｜JC：Joan的故事` -> `memoryark-love-password-joan`

The latest v4 review folder also contains `memoryark-jiangzicui-childhood` and `memoryark-wall-sakura-flavor`, but their input manifests point to `phase-02/stories`, so they are not counted as phase-01 completions.

## Priority Candidates

These have storybook images, aifilm images, and no current phase-01 v4 match:

- `01` `不虛此生｜顧師母的故事` - storybook 11, aifilm 45.
- `03` `被神找到的孩子` - storybook 13, aifilm 13.
- `05` `林湯玉秀女士的生命故事：愛與信心的旅程` - storybook 13, aifilm 13.
- `08` `歲月靜好，閨蜜情深` - storybook 11, aifilm 11.
- `10` `城市之魂與曠野之歌：筱玲的黃石深度紀行` - storybook 11, aifilm 11.
- `12` `永恆的愛與感恩` - storybook 12, aifilm 12.
- `14` `鏽蝕的榮光｜尹爺爺的故事` - storybook 11, aifilm 54.

## Needs Manual Confirmation

No story folder is missing storybook images.

These have storybook images but no aifilm images in the story folder:

- `04` `我的活力人生` - no `aifilm` directory found.
- `07` `秀娟的新生命` - no `aifilm` directory found.
- `09` `豐盛的生命旅程` - no `aifilm` directory found.
- `11` `戚大哥感恩妻子的故事` - no `aifilm` directory found; storybook text file is named `artivle.txt`, likely a typo for `article.txt`.

`13` also has no aifilm images, but it already has a matched current v4 output, so the recommended action is review/approve rather than rerender.

See `items.json` for the per-folder manifest.
