# Builder: edit and level up

Date: November 28, 2026. Approved by the site owner.

**Intent.** Let players reopen the character builder on a finished character, to change things and to level up.

**Goals**
- Edit character opens the builder filled in from any saved character: built, blank, imported, or older.
- Level up adds one class level, or a second class, then walks through points, skill ranks, feats, spells, and maneuvers. The review compares old and new values.
- Points, ranks, feats, slots, and tiers follow the character's real level and classes.

**Non-goals.** No shopping in edit or level up. Creating a character is unchanged.

**Anti-goal.** Saving must never wipe anything the builder does not cover: current Health, inventory, gold, magic items, notes, theme, custom spells.

**Approaches**
1. Extend the existing builder with edit and level modes. Picked: one set of rules, and it supports both jobs.
2. A separate level-up pop-up. Quicker, but repeats the builder's rules and cannot edit.
3. Rebuild the character from scratch. Wipes the data above.

**Decisions**
- The builder edits a draft. Save applies the draft on top of the character as stored at that moment, so shop purchases made in another tab survive.
- Level up without enough XP is allowed after a confirmation. It raises XP to the new level's minimum.
- Statistics while editing show saved base scores as numbers.
- A pool that was full stays full. Other current values do not change.
- Unspent or overspent points, ranks, feats, and slots show reminders and do not block saving.
- Level up can only add leveling points, ranks, and feats. Edit can remove them.
