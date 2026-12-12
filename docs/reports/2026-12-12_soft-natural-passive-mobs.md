# Soft Natural peaceful mobs — 2026-12-12

## Textures

Eight prepared sheets were copied after an exact alpha match: cow, pig, sheep, sheep fur, cat `black` (now the gray tabby), cat `red`, cat `siamese`, and bee. Chicken and both wolf coats were cut from the 1774×887 atlases onto the existing UV islands. Only opaque texels were written. Alpha matches the previous sheets.

Wolf states are `wolf/snowy.png`, `snowy_angry.png`, `snowy_tame.png`, and the same three for `ginger`. Angry eyes stay red by transferring the pixels that already differed on the old angry sheet. Taming does not change the coat. `wolf_collar.png` is shared.

## Wolf coats

`wolf` remains one mob kind. `pickWolfCoat` chooses `snowy` or `ginger` at 50%. The value is stored on the mob, serialized as `variant`, sent in entity snapshots, and restored. A save without `variant` becomes `snowy`. The appearance key includes the coat, so the client does not rebuild the material when the coat has not changed. Spawn weights are unchanged.

Cat ids stay `black`, `red`, and `siamese`, each one third. `ocelot.png` is unused.

## Not changed

Mob geometry, hitboxes, animations, tame rules, pet limits, and the hostile sheets from the previous step.
