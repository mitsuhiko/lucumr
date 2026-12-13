---
tags: ['python', 'tooling', 'tutorial']
summary: "Short tutorial on how to use fabric to deploy Python web applications."
facets:
  mood: {hopeful: 0.82, matter_of_fact: 0.15}
  scale: {craft: 1}
  time: {present: 0.66, past: 0.33}
  ai: {not_ai: 1}
  imagery: {none: 0.79, building: 0.14}
  stance: {advocate: 0.76, teacher: 0.13}
  actor: {individual: 0.81, idea: 0.12}
  ending: {open: 0.65, practical: 0.3}
  tension: 0.05
  certainty: 0.79
  valence: 0.77
  energy: 0.4
  wander: 0.46
  personal: 0.48
  humor: 0.11
  technical: 0.75
---

# Deploying Python Web Applications

Every once in a while I'm really impressed by a library I stumble upon.
A while back that was [virtualenv][virtualenv],
now i stumbled upon [fabric][fabric]. I was using
capistrano for a [project I was working on][project-i-was-working]
which was kinda okay but somehow I wasn't sold to it.

Yesterday however [apollo13][apollo13]
stumbled upon fabric which is capistrano just in Python, with a working
put command and less annoying in general.

In combination with a custom virtualenv bootstrapping script Python web
application deployment is a charm. One "fab bootstrap" later the servers
are creating a virtual python environment, compiling all dependencies,
checking out all eggs and initializing the application environment.
Updates are just one "fab production deploy" away.

And the best part is that fabric is not limited to Python. You can use
it to deploy anything you can control over ssh.

Here an example fabfile (the file that controls the deployment)

```python
set(fab_hosts=["srv1.example.com", "srv2.example.com"])


def deploy():
    """Deploy the latest version."""
    # pull all changes from mercurial and touch the wsgi file to
    # tell the apache to reload the application.
    run("hg pull -u; touch application.wsgi")


def bootstrap():
    """Asks for a list of servers and bootstrapps the application there."""
    set(fab_hosts=[x.strip() for x in raw_input("Servers: ").split()])
    run("hg clone http://repository.example.com/application")
    local("./generate-wsgi-file.py &gt; /tmp/application.wsgi")
    put("/tmp/application.wsgi", "application.wsgi")
```

Saved as fabfile.py "fab bootstrap" then asks for some servers and
bootstraps the application there, after changes in the repository you
can "fab deploy" the latest version. Of course that's just a very basic
made up example, but it shows how you can use fabric.

I'm using makefiles currently to execute common tasks for various Python
projects (like releasing code, resting unittests and much more), I
suppose fabric could also do that for me. And that would have the
advantage that it works for windows users too.

[virtualenv]: http://lucumr.pocoo.org/cogitations/2008/07/05/virtualenv-to-the-rescue/
[fabric]: http://www.nongnu.org/fab/
[project-i-was-working]: http://www.plurk.com/
[apollo13]: http://djangopeople.net/apollo13/
