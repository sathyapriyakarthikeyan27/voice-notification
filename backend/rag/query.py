"""Turn a behavior event + context into a natural-language retrieval query.

This is the heart of why RAG beats the extension's old tag-lookup: instead of
matching the bare label "doomscroll", we describe the *situation* in words, so
the embedder can surface memes tagged "time-waste" or "laziness" by meaning.
"""
from .schema import NarrateContext

# Each event -> a short situation description (the semantic seed of the query).
EVENT_SITUATION = {
    "idle_stuck": "The user is idle and stuck, staring at the screen without acting, procrastinating.",
    "doomscroll": "The user has been doomscrolling a feed for a long time, wasting time on social media.",
    "overfocus": "The user has been fixated on a single page for a very long time and needs a break.",
    "tab_switch": "The user just switched to a new tab and may be getting distracted from the task.",
    "deep_work": "The user is in deep focused productive work and deserves encouragement to keep the flow.",
    "rapid_context_switch": "The user is rapidly switching between many tabs, scattered and unfocused.",
    "late_night": "The user is browsing late at night past midnight and should think about sleep.",
}


def _time_phrase(hour) -> str:
    if hour is None:
        return ""
    if hour < 5:
        return " It is late at night."
    if hour < 12:
        return " It is morning."
    if hour < 17:
        return " It is afternoon."
    if hour < 21:
        return " It is evening."
    return " It is night."


def build_query(event: str, context: NarrateContext) -> str:
    situation = EVENT_SITUATION.get(event, f"Behavior event: {event}.")
    bits = [situation]

    if context.siteCategory and context.siteCategory != "other":
        bits.append(f"They are on a {context.siteCategory} site.")
    if context.site:
        bits.append(f"Site: {context.site}.")

    # Surface the strongest numeric signal for this event.
    if event == "doomscroll" and context.scrollSessionSeconds:
        bits.append(f"Scrolling for about {context.scrollSessionSeconds // 60} minutes.")
    elif event == "overfocus" and context.pageSeconds:
        bits.append(f"On this page for about {context.pageSeconds // 60} minutes.")
    elif event == "idle_stuck" and context.idleSeconds:
        bits.append(f"Idle for about {context.idleSeconds // 60} minutes.")
    elif event == "rapid_context_switch" and context.recentTabCount:
        bits.append(f"Jumped across {context.recentTabCount} tabs recently.")

    bits.append(_time_phrase(context.hourOfDay).strip())
    return " ".join(b for b in bits if b)
