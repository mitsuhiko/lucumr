---
tags: ['ai', 'thoughts', 'opensource', 'society']
summary: "On endings, beginnings, and bringing friends along."
facets:
  mood: {conflicted: 0.35, worried: 0.25, hopeful: 0.2, reflective: 0.2}
  scale: {community: 0.31, craft: 0.3, society: 0.23, industry: 0.1}
  time: {future: 0.79, present: 0.17}
  ai: {agents: 0.47, community: 0.24, society: 0.23}
  imagery: {road: 0.89}
  stance: {advocate: 0.89}
  actor: {machine: 0.61, group: 0.15, idea: 0.13, company: 0.1}
  ending: {call: 0.65, resolved: 0.19, open: 0.16}
  tension: 0.83
  certainty: 0.9
  valence: 0.57
  energy: 0.59
  wander: 0.43
  personal: 0.64
  humor: 0.15
  technical: 0.49
---

# Endings and Beginnings

Looking back at this year, I was very wrong.  In January I was convinced that
models had peaked and that we had already seen most of the change they would
bring to software engineering.

It felt this way because the way we wrote software throughout most of 2026 was
more or less the same and the code we produced looked similar too.  But the
shift in capabilities of the models has fundamentally changed my view of the
world.  If I look at what models do today versus what they did a year ago, it's
clear that profound changes are happening to our industry.

## New Bottlenecks

At the beginning of the year [I wrote about](/2026/2/13/the-final-bottleneck/)
how humans are now the bottleneck.  I'm ending the year realizing that's no
longer true, because we are increasingly [leaving the
loop](/2026/6/23/the-coming-loop/).  What holds us back
now are our inefficient systems.  I cannot tell you how many times I entered a
room in the last two months and heard MacBooks with their fans spinning.  And
compared to some of my peers we're living in the past here, because more and
more software engineers are moving off their local machines towards doing
development in ephemeral boxes in the cloud where you can't hear the fan.  But
the problem is the same there: it takes us minutes to verify instead of
milliseconds where we want to land.

There is now a push to not just make [languages that are more efficient for
agents](/2026/12/13/a-language-for-nobody/), but also to create programming
environments that are just fundamentally faster to iterate on.

And yes, those languages themselves are built at such speeds that it challenges
human comprehension.  [Blood](https://blood-lang.org/) is 1.5 million lines of
code and was written in two months.  And yet it makes no sense to dismiss it as
slop.  It's shockingly impressive for something produced this quickly, and it
won't be the last programming language shipped this way.

## Looking At Code

More and more I'm skipping the last pieces that remind me of traditional
software engineering.  Why are we still looking at code?  The path we're on will
ask very different questions, and very soon.  The entire concept of a
programming language that is to be consumed by a human programmer already looks
archaic.  We're testing the waters of formal verification right in our runtimes
and languages that do away with syntax and source code entirely.

We are looking for ways to do the least amount of work as we iterate with the
highest amount of compile time verification.  On that path, we're going to throw
all the things overboard that we once held dear and important.  It's not just
that languages will release without documentation for humans, we will also ship
them with tooling that is just made for agents.  You can already see quite a bit
of this with the new agentic languages that people are working on.  Their
compiler output is minimal and largely human unreadable but perfect for an agent
to work with.

What follows from this is uncomfortable.  None of this recent development was
intentionally made to exclude anyone, but it will by necessity.  These languages
are no longer meant for us humans.  The documentation, to the degree that it
exists, is now frequently hill climbed to be efficient for agents rather than
people, with exactly the results that you expect: terse and unreadable.  And
with that, they shut out anyone not willing or able to use agents.

## Bringing My Friends Along

As engineering moves in this direction, some people will not come along.  For
most of the people I know, that is not a question of ability or even of money.
It's a choice, and often a principled one.

Some of them that haven't made the move yet will leave the industry rather than
adopt these tools, and I understand why.  The argument about whether this
technology works is settled as the evidence is overwhelming.  The conversation
even by skeptics has moved on to whether we should be using it for moral or
ethical reasons or what it does to their communities or their sanity.  Those
concerns are all real, and there are many of them.

The moral and societal challenges bother me too and I think we need to take them
seriously.  Yet the world will not pause until we have them figured out.

Which is another reason why this moment is the hardest part of the transition.
We're crossing an event horizon.  There are now projects that are entirely made
with agents and are impenetrable to people who do not use those tools.  In some
cases the developers that created those projects don't even know how to
contribute to their own code bases without the help of agents, as script
runners, makefiles and build setups are no longer maintained or might not even
exist.

Many of the people I worked with, learned from and spent time with have made the
opposite choice.  To many of my former colleagues I have lost the plot, and some
of what I'm writing will look silly to them.  I'm writing it anyway, because
this technology is about to have a painful impact on the communities I call my
home.  It does not matter if it's Python, Rust or JavaScript, all of them will
be affected.

Take Rust.  People, including myself, have complained about the performance of
rustc since the very beginning.  I know for a fact that today most of that could
be fixed in very little time with agents alone.  I know it, because people do
it.  But the Rust project cannot and does not want to be run the way Blood is
run.  It is built on extensive code review, consensus building through the RFC
process and the people working on the language feel a level of responsibility
for the code they maintain that would be hard to do with agents at speed.
Neither the project nor its community is ready to make that switch.  It's
understandable, but it also puts the project into a tricky situation and it
won't be able to avoid dealing with what's happening to it forever.

## No Going Back

Today you can take a pre-existing project and have an agent clone it.  And you
won't just end up with a copy, but with a better version of it.  It can be made
faster, it can be made to be exactly what you want and it can be made in a way
that sidesteps some of the legacy cruft that the original software project had
to deal with.

What is going to unfold is both exciting and deeply disturbing because it will
question our very existence not just as programmers, but also as humans.  Just
in the last three months, while doing other work for Earendil, I built a new
implementation of both Python and
[JavaScript](https://github.com/earendil-works/djs).  I designed several
programming languages.  I replaced the firmware of my router with a custom one.
I made a handful of 3D games with my kids and a platform independent
[implementation of AirPlay](https://github.com/mitsuhiko/tvpipe) for
Jackbox-style games, and [a whole collection of games for
it](https://tvpipe.party/games/).  I got Linux running on an old iPhone and
wrote my own operating system.  I made an agent deployed to a hacked up CarPlay
adapter I bought from China.  I am now seriously playing with agentic
programming languages over Rust, I am routinely using "vibecoded" replacement
software for other things I used to pay a lot of money for including Photoshop
and Premiere.

And yet, if you ask me what I have accomplished this year that has really moved
the needle, it's the time I put into [Pi](https://pi.dev/cli) and [Roam](https://pi.dev/roam).  Not because I'm not proud of
the other things I created, but because there is not much of an audience for
them.  We can now all create software that is better than anything else we have
built before, in record time, but since everyone can do it, it hardly impresses.
Most of what I made I did not even put on GitHub anymore.

I'm in countless chats where friends and colleagues send me their latest
vibecoded things.  Individually they are remarkable, but I rarely care about
them.  That's where we are.

When it takes you a weekend to build an impressive 3D game, then there is very
little impressive about it.  Knowing that someone might have produced the same
thing in two years of work by hand also loses its weight, because it looks just
the same as some vibecoded project.  When [Tiny
Glade](https://en.wikipedia.org/wiki/Tiny_Glade) came out I was blown away by
it.  I have since seen so many clones, many of which look way better, scroll
past my feed.  It's impossible to judge these things by the human creative
energy that went into them, because you cannot tell any more.

Once you accept that conundrum, the questions change.  What happens to human
collaboration, what happens to quality: those questions don't go away, but the
people who have gone all in are working out their own answers from their own
experience.  And because they are no longer debating whether, they are exploring
genuinely new terrain.  And they are having fun!

## The Music Has Stopped

In a way I like thinking about the scene in Margin Call in which Jeremy Irons
says "So, now that we know the music has stopped, what can we do about it?"
There is a lot of power in recognizing the reality of a situation and working
with it.  Mourning how we used to do things is natural, but it will not change
where we are going.

We're living in times of dramatic and quick change and it has major consequences
everywhere.  This affects us all and instead of trying to resist it, we need to
find ways to be an agent of change and steer it in the right direction.  There
is a version of the future where Open Source will die a sorry death, destroyed
by this newfound abundance of generated code.  A future in which mortal wounds
were inflicted on communities by avalanches of low quality code.

But there is also a path to even better creations.  Far more ambitious projects
than we ever attempted because we were just not able to.  If we push the right
way we end up using better operating systems.  Open Source drivers for even the
most obscure hardware.  More secure and more user friendly software.  It's a
future we can have!  But it's one that will again require human collaboration
and people being open to the idea of doing things together and not alone.
Software might no longer be just for the western world with most of it
untranslated and made accessible to others.  Software might finally also be
enjoyable for people working in niche professions.

Now this does not move us past the moral problems, and it does not move us past
the fundamental challenges of access.  This technology is sadly heavily skewed
towards rich westerners who can dish out 200 USD a month to get access to this
token millionaire game.  But those of us who have the means should
be working hard towards building out a future that truly democratizes
that through a combination of Open Weight models, pushing down the token prices
quickly and by ensuring that laws and regulations are put in place to protect
the commons and not to destroy them.

The fight of the Open Source and Free Software communities for freely available
software under liberal licenses was an important one.  And we won it.  Now our
view has to shift to a dramatically different environment where large language
models are trained on information in the open, but the doors are being closed
behind the companies that came first.

Many of our communities see this change as a threat to their existence, and they
are not wrong about the risks.  But much of what is happening is also aligned
with the values we fought for in the first place.

And precisely because there are moral challenges and because we might see a
complete reconfiguration of labor I wish many of the people who are currently
opting out of that conversation were part of it.

## Machines of Power

The people training these models believe they are going to be so powerful that
you and I cannot be trusted with them.  That they need to be guarded and
protected and that, in the hands of the wrong people, they are weapons to be
compared with nukes.  I do not see what they see, but if that is the way they
think of that technology, then I don't believe for a second that the right
approach is to have private corporations, [domiciled in two
countries](/2026/6/13/americans-only/), be the ones that make those decisions of
right and wrong.

That push has to come from society and for society to be able to decide well, it
requires open minded people who are technical who can help be the mediators in
that conversation that is not taking place.  So I'm asking my friends who reject
my position to spend the holidays considering whether this technology deserves
[genuine engagement](/2026/4/11/the-center-has-a-bias/).  One that takes the
venture money, the politics and the moral quandaries seriously, without letting
them be the end of the conversation, and that looks for a path forward.

## The Next Generation

And if for no other reason than that our next generation is growing up with the
normality of this technology.  My kids are growing up with a search engine that
programs for them.  A chat bot that creates them learning material for school.
Surrounded by incredibly capable machines that are given to them.  That just
show up in their lives.  We have already badly messed this up with social media
and just having them walk into this without the adults in the room having found
a reasonable relationship would be very wrong.

Too many times have I heard some of my colleagues either jokingly or seriously
express that they will become farmers or just live in a cottage.  Closing a door
to the life they once had, because they are not sure how to exist in this
changing world.  If they don't know how to deal with it, with all the
experiences that they accumulated, how should our children?

In a way I am an optimist.  I just know that the next generation will find their
way, because humans always do.  But whether they find it in a world we helped
shape is still up to us.  I would much rather our Open Source communities be
part of shaping that future than wither into irrelevance.  And the folks with
decades of experience in those communities, the ones that are longing for the
old ways back, are exactly the voices that are missing the most for what comes
next.
