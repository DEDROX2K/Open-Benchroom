# Compass home screen: the ideas so far

A working note to think with. Nothing here is decided except what is under **Decided**, and nothing is built in the app.
The playable mock-ups are at https://claude.ai/artifact/EQtNekTbVvNngNW6TCE7RR (round 2 is showing now; round 1 is the
artifact's earlier version). The source of round 2 is `docs/compass-ideas/index.html`.

## The product in short

Benchroom is a desktop, web and phone app. **Compass** is its self-examination side: a person sits down, thinks deeply
about their life, writes down what they find, and in time turns that into action. It asks one question at a time, and the
next question comes from the previous answer.

It should feel like a **game, not an app**: one thing at a time, things build into place, choppy stepped motion like an
old machine, pixel icons, a monospace type, a grey background with white cards, green for yes and red for no.

### What Compass has today

- **A home with a figure.** A black robot-like figure with one blinking eye, "Open Your Brain" wired into its head, and
  white cards wired to places on its body: Loop Map (habit loops), Life Timeline, Calibration (sixty statements drawn as
  a five-trait map), Fear list, Sector Grid (each part of life, now and as you want it) and Your story.
- **Your story:** Past, Present and Future writing.
- **Also built:** Review, Comparison Trace, Rehearsal Room.
- **Listed as "Soon":** Weather Log, Body Map, Energy Ledger, Feeling Ladder, Unsaid Board, Control Grid, Worst-Case
  Ladder, Role Wheel, Permission Slips.

## The gap that started this

Everything leans towards what went wrong, what is wrong, what you fear and what must change. Someone could spend hours in
Compass and leave knowing thirty things they dislike about themselves, without being able to say:

- What am I good at? What have I achieved? What have I overcome?
- What do people appreciate about me? What makes me happy?
- What should I never take for granted? What should I preserve?

## Ideas from the first brief

**The Good**, a record of what is worth recognising and keeping: Achievements, Strengths, Happiness, People I Love,
Beautiful Memories, Moments of Courage, Personal Growth, Gratitude, Things I Like About Myself, Meaningful Experiences.

**Six spaces:**

| Space | Central question |
| --- | --- |
| Past | Where have I come from? |
| Present | Who am I today? |
| Future | Who am I becoming? |
| The Good | What is worth recognising about myself? |
| The Difficult | What am I avoiding or struggling with? |
| The Patterns | What keeps repeating in my life? |

**Achievements** as its own experience, one at a time:

1. What did you accomplish?
2. Why was it important to you?
3. What obstacles stood in your way?
4. What did you have to do to overcome them?
5. What qualities did you demonstrate?
6. How did you feel when you accomplished it?
7. Did you receive recognition for it?
8. If nobody ever knew about it, would it still matter to you?
9. What does it reveal about you?
10. What would you like your future self to remember about it?

Categories: personal, professional, educational, creative, relationships, physical, financial, overcoming adversity, acts
of kindness, other.

**Three kinds of question:** Discovery (something not yet considered), Exploration (dig into the answer), Evidence
(ground it in a real occasion). The AI helps investigate and never presents an interpretation as fact.

**Three layers of reflection:** what happened to me (experience), what I did (action), what it tells me about myself
(discovery). Used for good and hard experiences alike.

**The Evidence of Me:** a collection of real experiences that show strengths, weaknesses, values, fears, courage,
achievements and recurring behaviour. Not a personality profile and not a score.

## Round 1: six game-style home screens

**Rejected** for using a different look from Benchroom. The ideas themselves are still open as ideas.

| # | Idea | How it works | For | Against |
| --- | --- | --- | --- | --- |
| 1 | **Island map** | Six regions; your character walks to one; each answer plants a flag. | Strongest game feel; shows where you have never been. | Needs real pixel art; a region full of red could feel heavy. |
| 2 | **House** | A cut-away house: Past in the attic, The Good in the trophy room, The Difficult in the cellar, objects piling up. | Understood at a glance. | A seventh space would need a rebuild. |
| 3 | **Card table** | Six decks; draw one question; finished answers become cards in your hand. | Very easy to start. | Randomness is wrong for deep work. |
| 4 | **Trophy cabinet** | The Good as ten shelves; empty pedestals invite; each object opens a plaque with the three layers. | A place to return to on a bad day. | Covers The Good only. |
| 5 | **Star chart** | Each piece of evidence is a star; choose a quality and its moments join up. | Good view of patterns, drawn by the person, not the AI. | Sparse in the first week. |
| 6 | **Compass dial** | A needle turns to a space and shows one question. | Calm, simple on a phone, quickest to build. | Least game-like; little changes over time. |

## Round 2: explaining the good and the bad, in Benchroom's look

In all three, Past, Present and Future sit apart as **Your autobiography** (three chapters, with Life Timeline under
them), and the good and bad sit above it. Each has a first-time screen with one line that explains it.

### A. Carries and weighs

> Some things carry you. Some things weigh on you. You have both, and neither one is the whole of you.

The existing wired figure, one side each. Weighs on you: Loop Map, Fear list, Regrets, Put off. Carries you:
Achievements, Strengths, People I love, then the other Good collections as small buttons under the figure.

- **For:** the least new to build; nothing is labelled a good or bad part of you; The Good gets equal space.
- **Against:** only six cards fit on the figure.

### B. Keep and face

> Some of you is worth keeping. Some of you is waiting to be faced. What you face and get past, you keep.

Two lists either side of the figure. A row under Face has "I got past it": you say how, and it moves to Keep.

- **For:** shows growth without a score; answers "what have I overcome?" by itself.
- **Against:** a list, so less like a game; some things are never got past, and the wording must not push.

### C. Light and shadow

> What helps you can also cost you. The same persistence that built something can keep you in the wrong place.

One quality, two sides, each backed by a moment from your life: persistence and stubbornness, care and people pleasing,
caution and fear, ambition and never enough.

- **For:** the deepest; nobody is told they are bad; builds the Evidence of Me.
- **Against:** harder to grasp; fears, loops and people do not all have two sides.

## Decided

- Compass keeps **Benchroom's design language**, not a new look.
- **Past, Present and Future are a self-biography** and are their own category.
- Apart from the biography **there is good and there is bad**, and it needs a concept that explains that.

## Suggestions from Claude (not decided)

- Draw **Keep and face on the wired figure**.
- **No scores, levels or percentages.** Things only pile up; the game never grades the person.
- The three question kinds can follow the three layers: Discovery asks what happened, Evidence what you did, Exploration
  what it tells you.
- Calibration and Sector Grid measure rather than judge, so they need not sit on either side.

## Open questions

1. What is the concept called that explains good and bad, and what words does the person see?
2. Where do Calibration, Sector Grid, Loop Map and Fear sit?
3. Is The Patterns a space, or something seen across the others?
4. Is the Evidence of Me its own screen, and when does it appear?
5. Which Good collections deserve their own card, and which are only categories?
6. Can something move from the hard side to the good side, and who says when?
7. What does the home look like on day one, when everything is empty?
8. How does it fit on a phone?

## Rules any answer has to keep

- One thing at a time; nothing pops in; every transition is stepped, never smooth.
- Never a timer on the person, and nothing that nags.
- Background `#EDEDEF`, white cards, 4px corners, fonts Chivo, Chivo Mono and IM Fell English only.
- What the person and their local AI say to each other is never logged, tracked or reused.
- Works on phones, and in the derived dark mode.
