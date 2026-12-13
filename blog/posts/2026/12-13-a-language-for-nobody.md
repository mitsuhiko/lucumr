---
tags: ['ai', 'thoughts', 'engineering', 'rust', 'go', 'python']
summary: "Agents went to Rust, then rewrote the Rust compiler, and now they are growing their own languages."
facets:
  mood: {reflective: 0.84}
  scale: {craft: 0.62, community: 0.34}
  time: {present: 0.66, past: 0.18, future: 0.16}
  ai: {agents: 0.79, community: 0.2}
  imagery: {building: 0.44, growth: 0.37}
  stance: {observer: 1}
  actor: {machine: 0.99}
  ending: {open: 0.95}
  tension: 0.73
  certainty: 0.24
  valence: 0.36
  energy: 0.38
  wander: 0.4
  personal: 0.42
  humor: 0.31
  technical: 0.64
---

# A Language For Nobody

Earlier in the year I wrote about [what a language for agents][lang-for-agents].
The basic premise was that there would be languages for agents and probably that
they take quite a bit of Go and effect systems.  Mere ten months later and there
has been a Cambrian explosion of people dabbling with languages for agents.  But
in some sense we have moved on so quickly that rather than sitting down and
designing languages for agents, I think we have already reached the point where
agents build languages for agents.

## Early Winners

While last year there was a clear benefit to using Go as language, there has
been a major move towards Rust in recent months.  For if you listen to Kately
Lesse from Anthropic [on the Pragmatic Engineer][pragmatic] you will learn that
Anthropic moved their Python stack to Rust for the API server, including the
messages API mostly automated.  But the most interesting tidbit was that they
did it without knowing Rust and over Go, which they picked previously for
services because it was a good middle ground.  Fast and friendly to humans.

Rust has a benefit over Go and that is that you get more verification along the
way.  Rust lets an agent write mostly safe code and the combination of type
system and the borrow checker results in a lot more verification before you run
the program.  As a result a lot of code now is written in Rust, but the old
challenges of Rust are now presented to many more people that previously did not
care about Rust at all.  Rust's bad compilation model which leads to slow
compile times and massive disk usage is turning into a major source of pain for
high concurrency agentic workflows.

## Compiler Slop

A common theme on Twitter now is that people are frustrated with some of the
behaviors of how Rust works, primarily compile times and disk footprint.  And
armed with the new powers of their software factories we have now seen an
explosion of [slopforks][slopfork] of Rust's compiler.

There is [Relax][relax], [rustd][rustd], [blaze][blaze] and many more.  Most of
them by people from what I can tell with no background in either language or
compiler design.

But then it's also known names.  For instance if you dig a bit around on GitHub
you will come across Astral's [Ohm][ohm] experiment.  It's a traditional fork of
the Rust toolchain with agents hillclimbing to faster compile times and lower
disk space.  It compiles more than twice as fast and uses about half the disk
space.  The Rust project's relationship to AI is complicated.  For the most
part the people working on it are skeptical of it, and while upstream Rust is
making [improvements too][parallel-frontend] it's just not match for the army of
agents.

## Language Slop

But we might not even see a significant time for Rust to move towards agents
because we're already reaching the next step where the entire language is built
by agents for agents.  Doesn't mean humans are not involved, but a lot less
than in the past.  Kit Langton from Anomaly [announced][blood-announce]
[Blood][blood] in November which wants to replace Rust for Anomaly's uses.

It types effects, stores code apparently in sqlite and has no unsafe.  Apparently
initially built in under 12 hours, now supposedly has 35k commits and they are
already shipping code built on it for their command line tool replacements.  They
are replacing fd, du, jq and awk with blood reimplementations.

Blood is probably the one the Twitter algorithm might throw into your timeline
the most given Anomaly's strong and absurdist marketing but there are tons of
languages out there that are written in similar ways.

In part this works because there are plenty of oracles around.  So you can build
the blood language and improve on it, while the language is used to build things
like ripgrep against the original Rust implementation and tests.  That lets you
hillclimb your way to better compile and token efficiency because you have a
known good reference piece.

It's not just languages that benefit of this, but also just general
improvements.  Probably Python will stick around for a tiny bit longer so Astral
had Codex write a CPython bytecode compiler in Rust that [emits identical
output][serc] on the top 10,000 PyPI packages.  I mentioned before [in the
context of slopforks][theseus] that an excellent test suite is all you need for
a reimplementation.  But I also know at this point that you can have an agent
build a really good test suite against almost any tool that exists.  For
instance one of my attempts of a non GPL implementation of lineread just ran
against a readline binary and use that to generate tons of tests which I then
used to create a new implementation against.

## Agent vs Human

If you remember my [rant about Astra][astra] you will remember that I called the
code that comes out of it objectively bad from a human perspective.  Yet at the
same time Astra comes out on top of [SlopCodeBench][humanlayer-scb].  So by some
measure of slop, Astra does best.  Astra does not write with human readers in
mind but for token efficiency and agents.

And none of this has improved.  Astra 6.3 is absolutely amazing as a model, but
the code it generates looks repulsive.  If you want to commit this into a
traditional codebase, you would feel opposition.  And I don't think we will see
a return to the old behavior.  There is no reason to consider the new style of
code generation that comes out of Astra style models to be a training bug.  It's
what this code will look like when it's written for agents.

I think we're at some sort of really weird schism where we are right at the
middle point of where some people are writing code for humans, some have agents
write code and they never look and some try to straddle the vanishing space in
the middle.  But there might be a lot of issues with this.

## What Happens to the People?

When a language is written by humans, there are humans behind it.  That carry
responsibility, create communities, are fun to hang out with.  What brought
me into this industry was language communities and cool folks that let me take
part in it.  Python was so damn dependable and I love hanging out with those
folks still.  It worked so well because the shelf life of Python was decades.
And that extended to Rust for me.  The decade plus that I spent with Rust I also
met so many clever and fun people and it was just a pleasure to hang out with.

All these projects were also great because while they supported billion dollar
companies, the actual communities were just fun and open.  They created the
space for mentorship, relationships and genuine friendships.  It's hard for me
to imagine that humans will apply the same level of care and motivation for
something that is purely machine made.

Will we see a conference for humans for a hypothetical language built by agents
for agents?  Maybe we will.  But I wonder what will happen to the communities
around programming languages that already exist as well.

And existing communities takes sides.  Zig [banned LLM contributions][zig-ban]
while its then most prominent user, Bun, [moved to Rust][bun-rust].  Rust is
currently somewhere in the middle but not bought in enough that the AI folks
would find it a welcoming space for them.

In the past you wanted languages with a long shelf life and a community because
there was value in it.  Maintenance was hard, having humans be determined to do
it was a good idea for everyone.  But now, will you build your own language to
ship your company?  Or will you build on someone's slop language that they might
or might not support two years from now?  I want to say you wouldn't, but the
reality is that the cost of doing so is probably worth it.  For as long as you
can move off, why not gamble a bit?  But then you might also end up being a
language community of one.

Not sure where this will go yet, but it's an interesting point in time.  Maybe
the human connection will move away from programming languages and frameworks
because their relative utility will go away.  And then maybe it's replaced by
communities around just AI based software engineering in a particular space?  Or
maybe programming languages and their respective communities will have a longer
shelf life than I'm currently assuming.

[lang-for-agents]: /2026/2/9/a-language-for-agents/
[astra]: /2026/9/7/astra-why/
[theseus]: /2026/3/5/theseus/
[slopfork]: https://en.wiktionary.org/wiki/slopfork
[pragmatic]: https://newsletter.pragmaticengineer.com/p/how-anthropic-builds-software-in
[relax]: https://github.com/makepad/relax
[rustd]: https://github.com/DioxusLabs/rustd
[blaze]: https://github.com/indexable-inc/blaze
[parallel-frontend]: https://blog.rust-lang.org/2026/11/16/enabling-parallel-frontend-on-nightly
[ohm]: https://github.com/astral-experiments/ohm
[serc]: https://x.com/charliermarsh/status/2119900423066669175
[blood]: https://blood-lang.org/
[blood-announce]: https://x.com/kitlangton/status/2119137520529375499
[humanlayer-scb]: https://github.com/humanlayer/advanced-context-engineering-for-coding-agents/blob/main/benchmarking-new-models-on-slop-code-bench.md
[zig-ban]: https://kristoff.it/blog/contributor-poker-and-ai
[bun-rust]: https://ziggit.dev/t/bun-is-being-ported-from-zig-to-rust/15330
