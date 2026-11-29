# Character Sheet Notes

Built November 3, 2026 from Sparks (New).xlsx, the Basic Rules (revised November 3, 2026), and the class pages on this site.

## Files

All files live in `Webpages/`.

| File | Job |
|---|---|
| character-sheet.html | The page. Loads the shared header, styles.css, and the three scripts. |
| character-sheet.css | Sheet styles. Uses the colors and fonts from styles.css. |
| character-sheet-data.js | Game data: classes, races, weapons, armor, shields, traits, tools, skills, conditions, spells, maneuvers, feats. |
| character-sheet.js | The rules engine and the page itself. |
| shops-data.js | The shop lists. The sheet reads item effects from here. |

The old sheet files are in `_archive/character-sheet-v1/`.

## Saving

Characters save in the player's browser (localStorage) as they type. Each player can keep several characters and switch between them. Export gives a .json file or copyable text. Import reads either one, and also reads exports from the old sheet. Nothing goes to a server.

## Editing game data

Open character-sheet-data.js in VS Code. It is plain JSON after `window.SPARKS_DATA =`.

- New weapon: add an entry to `"weapons"` with name, die, traits, price, range, and type.
- New armor or shield: add to `"armor"` or `"shields"`.
- New spell, maneuver, or feat: add `[name, school, rank, page]` to `"spells"`, `[name, tier, page]` to `"maneuvers"`, or `[name, page]` to `"feats"`.
- Class tables and features come from the class pages. Edit `"classes"` to change them.

## Automatic effects

Added November 23, 2026. The sheet applies bonuses from equipped magic items, class features, church blessings, and Other features. Each bonus is one line of text, such as `Mana +5` or `Resist {Fire|Cold} +10`. ITEM-EFFECTS.md, next to this file, explains the format.

- Item effects live in the `"effects"` list of each item in shops-data.js. 105 Marionette's Market items and 10 church blessings carry them.
- Class feature effects live in the `"effects"` list of each feature in character-sheet-data.js. 44 features carry them.
- Choices show a menu and situational bonuses show a switch. Both save with the character.
- The Bonuses & Rules tab lists every active effect and flags any line the sheet cannot read.
- Items with no `"effects"` list still use the old description guesswork.

## Chosen weapon and magic item forge

Added November 24, 2026.

- Each weapon has an In hand box and, once a feature needs it, a Chosen weapon box. Ticking one chosen weapon unticks the others.
- Chosen Blade, The Righteous, Weapon Expert, and Ninja's Precision now apply to weapons. The Combat tab shows each weapon's decisive range, Critical Chance, and Enchanted level. Tap a number to see where it comes from.
- Forge a magic weapon (Weapons box) buys a new weapon with magic. Enchant on a weapon, armor, or shield adds magic to one the character has. Upgrades charge the price difference. Save without paying records loot.
- The magical bonus adds to attack and damage, or to AC and every save on armor and shields. Enchanted ignores 5 resistance per level.
- Magic weapons, armor, and shields count as Miscellaneous items. Each takes an attunement slot and works only while attuned. The Attunement box on the Gear tab lists them in the slots they fill. The forge attunes new gear when a slot is free. Ticking Attuned with every slot full is refused. Traits add attack bonuses, Enchanted levels, extra dice, dice against creature types, ignore lines, and effects such as Spell DC +1 or Health +10.
- Attack rolls use the weapon's decisive range and Critical Chance, roll magic dice once without multiplying them, and list Enchanted and ignore lines.
- The magic works only on the item it was made for. Switching a weapon or armor keeps the magic stored until the player picks that item again.
- Magic Item +1 to +10 in the shops links to the forge.

## Character builder and General Smithing

Added November 25, 2026.

- Create character opens a step-by-step builder before the sheet: name, race, class, subclass, statistics, spells or maneuvers, equipment, then review. The finished character opens on the sheet.
- The builder shows first when the browser has no characters of its own. Blank sheet skips it. A link to character-sheet.html#new opens it straight away.
- Statistics use the Selective Array (12, 12, 10, 8, 7, 6, 4) or GM approved scores, then the 2 level 1 leveling points.
- Spells list the common schools plus any school the class or a level 1 subclass feature names. A box shows every school for GM approved picks.
- Level 1 characters get 1,000 GP (START_GOLD in character-sheet.js). Equipment buys from General Smithing and the General Store.
- General Smithing is a new shop in shops-data.js, built from the weapon, armor, and shield tables in character-sheet-data.js. Items without a price stay out. Weapons, armor, and shields bought in the shops have an Equip button in the sheet inventory.
- Shops.xlsx does not have General Smithing. If you rebuild shops-data.js from it, add the shop again.

## Edit character and Level up

Added November 28, 2026. Design: docs/superpowers/specs/2026-11-28-builder-edit-level-up-design.md.

- Edit character and Level up, in the toolbar, open the builder on the current character. Level up is highlighted when XP is ahead of the class levels.
- `startEditor` reads a character into the builder. `bApply` writes the draft back over the stored character and touches only the fields the builder has steps for.
- Level up adds one class level or a second class. Without enough XP it asks first, then sets XP to the new level's minimum.
- Reminders about unspent points, ranks, feats, and slots never block saving.

## Rules the sheet follows where the Google Sheet differed

Each of these has a switch on the Bonuses & Rules tab, per character.

| Value | Basic Rules (default) | Google Sheet |
|---|---|---|
| Physical and Magical Armor | 5 × modifier | 10 × modifier |
| AC with no armor | 10 + Finesse modifier | Finesse modifier only |
| Initiative | d20 + Wits | d20 + Finesse |
| Survival | Wits | Finesse |
| Critical Chance | Wits score | Wits base score only |
| Weapon attack stat | Higher of Str or Fin | Finesse checkbox per weapon |
| Racial stat bonuses | Added automatically | Typed into Base |
| Maneuver attack | Stat modifier only | Stat modifier only |

## Google Sheet bugs fixed

- Carrying capacity read the Strength primary bonus cell (C13), not the Strength score.
- Weapons 2 to 4 used weapon 1's Finesse checkbox for damage.
- With no armor, AC dropped the shield and the AC bonus.
- Resistance (Mind) had "Pack Keeper" for class 1, so Pact Keepers got no Mind save bonus from class 1.
- The class 2 save formulas checked class 1 for Priest (Mind) and Phantom (Body).
- Tool rows 2 to 10 subtracted the wrong cell for the Lockpicking Kit penalty.

## Questions for you

- Priest Mana: resolved to 4 per level (matches Basic Rules, class page, and sheet).
- Warrior Stamina: resolved to 20 at level 20 and 21 at level 21 (matches Basic Rules and sheet; fixed on the Warrior class page).
- Priest level 15: resolved to Trance of Guidance (fixed on the Priest class chart and sheet data).
- Robes (AC 5), Lamellar (8), and Shadowcloak (8) give less AC than no armor under the Basic Rules formula.
- The Piercing weapon trait (spend 2 AP for true damage) shares its name with the Piercing damage type. A rename such as Armor Piercing would help.
- Weapon damage types: the Equipment tab lists every weapon as Physical. The sheet assigns Piercing, Slashing, or Bludgeoning to each, and players can change it per weapon.
- Shield weights: Buckler 10 kg, Kite Shield 5 kg, Round Shield 1 kg look reversed. Rondache, Tower Shield, and Spiked Shield have no price or weight.
- Maneuver attack: the Basic Rules do not say whether it adds level.
- Transmuting: resolved as a +1 trait (matches Basic Rules, magic items table, magic traits page, and sheet).
- Greater Storing was listed at +1. Fixed to +3 on the magic traits page and the sheet, above Storing at +2.

## Class themes

- Classic lives in `Webpages/character-sheet.css`. The seven class themes live in `Webpages/character-sheet-themes.css`, inside `@media screen`, so every theme prints like Classic.
- The theme is saved per character and set as `data-theme` on `#cs-app`. New characters start on Classic.
- Each class theme overrides the theme tokens at the top of `character-sheet.css`: colors (`--cs-leaf`, `--cs-ink`, `--cs-red`, `--cs-amber`, `--cs-gold`, gauge inks), fonts (`--cs-display`, `--cs-body`, `--cs-name-font`), surfaces (`--cs-wrap-bg`, `--cs-box-bg`, `--cs-tab-bg`, `--cs-btn-bg` and friends), the level badge (`--cs-seal-bg`, `--cs-seal-fill`, `--cs-seal-shape`) and the number frame (`--cs-frame`, `--cs-frame-fill`, `--cs-frame-on`, `--cs-frame-dx`, `--cs-frame-dy`).
- Scoping rule: sheet parts use `#cs-app[data-theme="<id>"] .cs-wrap:not(.cs-builder) ...`. The character builder re-declares Classic tokens and stays Classic.
- Ornaments, badges and frames are inline SVG in the CSS. No image files.
- `character-sheet.js` loads only the active theme's Google Fonts (`THEME_FONTS`).
- Tests: `tools/tests/test_sheet_themes.py` (pytest and Playwright). The Classic screenshot check needs a baseline: run `MAKE_BASELINE=1 pytest tools/tests/test_sheet_themes.py::test_make_baseline` on a known-good Classic first.
- Classic has two low-contrast spots left as they were: the Go shopping button text matches its red button, and the remove × on an active condition chip is hard to see. The class themes fix both.
