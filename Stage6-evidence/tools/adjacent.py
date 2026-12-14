from tests51 import *
targets='armor-hud block-action-intent bow-player-timeline bow-release-intent combat creative-flight emotes entity-death-animation fire-contact-sunlight-minecart fire-overlay-hurt inventory-controls inventory-intent-composition inventory-mobile-cursor inventory-pointer-gesture inventory-pointer-hit-test inventory jump-lock-flight ladder-climbing local-player-prediction minecart-controls minecart-world-border mob-hurt-flash mobile-controls-sky-hud mobile-controls-ui-auction mobile-sneak-flight online-creative-flight-prediction player-armor-network potion-effects-hud prediction-invariant prediction-timeline remote-appearance-join remote-interp-diagnostics remote-player-fire repair-potion spectator-presence tnt-minecart totem-burst survival-air survival-death-invariant'.split()
files=['tests/'+s+'.test.ts' for s in targets]
run(F,'adjacent',files)
if failed('adjacent'):
 run(M,'adjacentOld',list(failed('adjacent')))
