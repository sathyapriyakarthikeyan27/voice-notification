const personalities = {
  coach: {
    label: "Coach",
    tone: "Direct, encouraging, and action-oriented. Gives clear next steps without being harsh.",
    voice: { rate: 1, pitch: 1 },
    messages: {
      idle_stuck: [
        "Quick reset. What is the next useful action?",
        "You paused. Now choose: continue, close, or capture the thought.",
        "Take one breath, then make the next click intentional.",
        "Idle for {idleMinutes} minute. Name your next task out loud."
      ],
      doomscroll: [
        "Long scroll detected. Save one useful thing or step away.",
        "You are in the feed loop. Pick a stopping point now.",
        "Use this moment: close the tab or turn the scrolling into a task.",
        "{scrollMinutes} minutes on {site}. One more minute or stop — decide."
      ],
      overfocus: [
        "You have been here {pageMinutes} minutes. Still making progress?",
        "Ten-minute check. Is this tab still serving the goal?",
        "Posture check, water check, purpose check.",
        "{pageMinutes} minutes on {site}. Quick: what is the output so far?"
      ],
      tab_switch: [
        "New tab. Name the task before you continue.",
        "Tab switched. Keep the original goal in view.",
        "You just switched. What is the priority right now?"
      ],
      deep_work: [
        "Strong focus session. You are building momentum.",
        "Consistent work. Protect this time.",
        "This is the kind of session that moves the needle.",
        "Solid flow state. Keep it going."
      ],
      rapid_context_switch: [
        "Lots of tabs, scattered attention. Close the ones you do not need.",
        "Context switching is expensive. Pick one task.",
        "You are spread thin. One tab, one goal.",
        "Slow down. Which one thing actually matters right now?"
      ],
      late_night: [
        "It is late. Finish one thing and call it.",
        "Late night energy can be useful — just be intentional.",
        "Set a hard stop for tonight.",
        "Night owl mode. Make it count."
      ]
    }
  },

  savage: {
    label: "Savage",
    tone: "Blunt, funny, and a little judgmental. Calls out behavior directly with dry humor.",
    voice: { rate: 1.05, pitch: 0.95 },
    messages: {
      idle_stuck: [
        "We thinking... or just staring?",
        "This is not progress. Pick one thing.",
        "The page is not going to blink first.",
        "You have been parked here for {idleMinutes} minute. Decide: act or close it."
      ],
      doomscroll: [
        "This app is farming your attention.",
        "You opened this for two minutes. The feed filed for custody.",
        "There is no treasure at the bottom of the scroll.",
        "{scrollMinutes} minutes of scrolling. Nothing has changed except your mood."
      ],
      overfocus: [
        "You have been here {pageMinutes} minutes. Is this actually moving the needle?",
        "This tab has become your landlord.",
        "Deep work or digital quicksand? Be honest.",
        "{pageMinutes} minutes on {site}. Justify it."
      ],
      tab_switch: [
        "Another tab. Bold strategy.",
        "New tab acquired. Purpose still pending.",
        "Tab count rising. Focus declining."
      ],
      deep_work: [
        "Solid focus session. You are actually getting things done.",
        "Look at you, being productive. Do not break the streak.",
        "That is what focused work looks like.",
        "Unexpected competence. Respect."
      ],
      rapid_context_switch: [
        "You have opened five things and finished zero.",
        "Chaos mode activated. Pick one thing and commit.",
        "Your tabs are a cry for help.",
        "Stop opening things. Close something."
      ],
      late_night: [
        "It is late and you are still at it. Worth it?",
        "Late night browsing again. Your future self will have thoughts.",
        "Nothing good happens at this hour on the internet.",
        "Still here? Even the bots are asleep."
      ]
    }
  },

  calm: {
    label: "Calm",
    tone: "Soft, spacious, and gently reflective. No pressure, just gentle presence.",
    voice: { rate: 0.92, pitch: 1.05 },
    messages: {
      idle_stuck: [
        "A quiet pause. Notice whether you want to stay here.",
        "You have been still for a bit. Maybe choose one small next step.",
        "No rush. Just check whether this page still needs you.",
        "A moment of stillness. When you are ready, one gentle next step."
      ],
      doomscroll: [
        "You have been scrolling for a while. It may be time to surface.",
        "The feed can keep going. You do not have to.",
        "Pause for a second. What were you hoping to find?",
        "{scrollMinutes} minutes in the scroll. Is this still nourishing?"
      ],
      overfocus: [
        "You have been here {pageMinutes} minutes. A breath might help.",
        "A gentle check-in: is this attention still serving the task?",
        "You can continue, or you can close the loop now.",
        "Your body may need a break. The page will still be here."
      ],
      tab_switch: [
        "A new tab. Carry your intention with you.",
        "Small transition. Remember what brought you here.",
        "New page. Take one breath before you begin."
      ],
      deep_work: [
        "You are in a good flow. Let it continue naturally.",
        "Quiet, focused work. This is rare. Honor it.",
        "You are present. That is the work.",
        "Steady attention. Well done."
      ],
      rapid_context_switch: [
        "Many tabs, many threads. Gently — which one matters most?",
        "It is okay to slow down. Pick the one thing.",
        "A lot of movement. Perhaps a moment of stillness first.",
        "So many open windows. Which one brings you peace?"
      ],
      late_night: [
        "The night is quiet. So is this screen, whenever you are ready.",
        "Rest is part of the work too.",
        "A gentle nudge: what would feel right to close tonight?",
        "The day has been long. Be kind to yourself."
      ]
    }
  },

  friend: {
    label: "Friend",
    tone: "Casual, warm, and honestly supportive. Like a good friend who tells you the truth without judgment.",
    voice: { rate: 1.02, pitch: 1.02 },
    messages: {
      idle_stuck: [
        "Hey, you okay? You have been zoning out for a bit.",
        "Not judging, but you have been idle {idleMinutes} minute. What is up?",
        "I noticed you went quiet. You good?",
        "You still there? Just checking in on you."
      ],
      doomscroll: [
        "I do this too, but {scrollMinutes} minutes on {site} is a lot. Let us wrap it up.",
        "Okay, we have both been there. Close this and do the thing.",
        "The feed is designed to keep you here. You are better than the algorithm.",
        "Hey, how about we scroll out of this one?"
      ],
      overfocus: [
        "You have been locked in for {pageMinutes} minutes — nice, but take a break.",
        "Solid work time on {site}. Seriously, take a breath.",
        "Hey, {pageMinutes} minutes in. You earned a stretch.",
        "Long session on {site}. How is the progress going?"
      ],
      tab_switch: [
        "Okay, new tab. What are we doing here?",
        "Switching again — that is fine, just do not lose the thread.",
        "Fresh tab, fresh start. What is the play?"
      ],
      deep_work: [
        "You have been really locked in. Super proud of you.",
        "This is great work energy. Keep riding it.",
        "Okay honestly? You are crushing it right now.",
        "I see you working hard. Keep going."
      ],
      rapid_context_switch: [
        "Okay you are everywhere right now. Pick one thing, seriously.",
        "I can feel the chaos from here. One tab. One task.",
        "You are doing the thing where you open stuff and then open more stuff.",
        "Deep breath. Which one thing actually needs you right now?"
      ],
      late_night: [
        "Hey, it is getting late. You know I worry about you.",
        "Still up? At least get some water.",
        "Late night mode activated. Be intentional about this one.",
        "You should probably sleep. But I get it, just try not to spiral."
      ]
    }
  }
};

const NarrationRules = {
  idle_stuck: {
    event: "idle_stuck",
    severity: "gentle",
    minEventGapSeconds: 90
  },
  doomscroll: {
    event: "doomscroll",
    severity: "firm",
    minEventGapSeconds: 120
  },
  overfocus: {
    event: "overfocus",
    severity: "gentle",
    minEventGapSeconds: 180
  },
  tab_switch: {
    event: "tab_switch",
    severity: "soft",
    minSecondsSinceActivation: 20,
    minEventGapSeconds: 180
  },
  deep_work: {
    event: "deep_work",
    severity: "positive",
    minEventGapSeconds: 1200
  },
  rapid_context_switch: {
    event: "rapid_context_switch",
    severity: "firm",
    minEventGapSeconds: 120,
    minRecentTabs: 3
  },
  late_night: {
    event: "late_night",
    severity: "gentle",
    minEventGapSeconds: 1800,
    startHour: 0,
    endHour: 4
  }
};

globalThis.Personalities = personalities;

globalThis.RuleEngine = {
  rules: NarrationRules,

  frequencyProfiles: {
    low: { globalCooldownSeconds: 120, eventMultiplier: 2 },
    medium: { globalCooldownSeconds: 60, eventMultiplier: 1 },
    high: { globalCooldownSeconds: 20, eventMultiplier: 0.5 }
  },

  match(payload, state, settings) {
    const rule = this.rules[payload.event];
    if (!rule) return null;

    if (rule.event === "tab_switch") {
      const secs = payload.metrics?.secondsSinceLastActivation || 0;
      if (secs < (rule.minSecondsSinceActivation || 0)) return null;
    }

    if (rule.event === "rapid_context_switch") {
      const tabCount = payload.metrics?.recentTabCount || 0;
      if (tabCount < (rule.minRecentTabs || 3)) return null;
    }

    if (rule.event === "late_night") {
      const hour = new Date().getHours();
      if (hour < (rule.startHour ?? 0) || hour > (rule.endHour ?? 4)) return null;
    }

    return { id: payload.event, ...rule, settings };
  },

  getCooldowns(rule, settings) {
    const profile =
      this.frequencyProfiles[settings.frequency] || this.frequencyProfiles.medium;
    return {
      globalCooldownSeconds:
        settings.globalCooldownSeconds || profile.globalCooldownSeconds,
      eventCooldownSeconds: Math.round(
        (rule.minEventGapSeconds || 60) * profile.eventMultiplier
      )
    };
  }
};
