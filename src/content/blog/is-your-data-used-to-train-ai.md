---
title: "Is your data used to train AI? ChatGPT, Claude and Copilot"
description: Which ChatGPT, Claude, Copilot and Gemini plans train on what your staff type, how to turn it off, and what Australian privacy law expects.
date: 2026-12-09
author: kieran
category: guides
service: automation
pillar: 1
term: is my data used to train AI
adds: Plan-by-plan answers for ChatGPT, Claude, Copilot and Gemini after the 2025 and 2026 changes, tied to the OAIC's guidance, the December 2026 privacy policy rule and the risk of staff working on personal accounts.
cta: consultation
related: [ai-agents-in-a-small-business]
cover: ./covers/is-your-data-used-to-train-ai.jpg
coverAlt: A folded sheet of paper served on a dinner plate under a glass dome, the dome padlocked and chained to the plate, with a knife and fork set beside it.
draft: false
---

It depends on the plan, and on whose account is signed in. On ChatGPT's
personal plans, what you type can be used to train OpenAI's models unless
someone turns that off. Claude's personal plans and Gemini on a personal
Google account each have a setting that decides it, and Microsoft's updated
Copilot app for personal accounts does not train on it. On the business
versions of all four, your data is not used for training by default.

In most small businesses the risk is a staff member pasting a client's
details into a free account. The Australian Cyber Security Centre's
[guide to AI for small business](https://www.cyber.gov.au/business-government/secure-design/artificial-intelligence/artificial-intelligence-for-small-business)
gives an example from early 2025: a contractor working for an Australian
organisation uploaded names, contact details and health records of people in
a government program into an AI system. It was a serious data spill and a
notifiable data breach.

## Which AI tools train on your data?

Every provider here sells the same models twice: to people, on consumer
terms, and to businesses, on business terms. The terms decide training,
retention and who holds the settings. Paying does not move you from one to
the other. ChatGPT Plus and Pro, and Claude Pro and Max, are personal plans
with personal terms, whatever card pays for them.

| Tool | Personal plans | Business plans |
| --- | --- | --- |
| ChatGPT | Free, Go, Plus and Pro can be used for training until you turn it off ([OpenAI](https://help.openai.com/en/articles/5722486-how-your-data-is-used-to-improve-model-performance)) | Business, Enterprise, Edu and the API are not used by default |
| Claude | Free, Pro and Max: each person chooses ([Anthropic](https://privacy.claude.com/en/articles/12109829-how-do-i-change-my-model-improvement-privacy-settings)) | Team, Enterprise and the API are not used by default ([Anthropic](https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training)) |
| Copilot | The updated app does not train on your chats; the older app does unless you switch it off ([Microsoft](https://support.microsoft.com/en-au/privacy/microsoft-copilot/activity-history)) | Work and school accounts are not used ([Microsoft](https://support.microsoft.com/en-au/privacy/data-protection-when-using-microsoft-365-copilot-chat-for-work-or-school)) |
| Gemini | A setting in Gemini History decides it ([Google](https://support.google.com/gemini/answer/13594961?hl=en)) | Workspace content is not used outside your domain without permission ([Google](https://knowledge.workspace.google.com/admin/gemini/generative-ai-in-google-workspace-privacy-hub?hl=en)) |

This is what each provider's own pages said when we checked them in
December 2026. Several changed their rules during 2025 and 2026, so check the
page again before you rely on it.

### Does ChatGPT train on your data?

OpenAI says it may use content from Free, Plus and Pro to train its models.
To stop it, turn off "Improve the model for everyone" under Settings, then
Data controls. On those plans, rating a reply with a thumbs up or down can
send the whole conversation for training even if you have opted out
([OpenAI](https://help.openai.com/en/articles/5722486-how-your-data-is-used-to-improve-model-performance)).
OpenAI's [page on ChatGPT Go](https://help.openai.com/en/articles/11989085)
says Go conversations may be used too, with the same right to opt out.
Temporary Chat is not used for training, though OpenAI may keep a copy for up
to 30 days for safety
([temporary chat FAQ](https://help.openai.com/en/articles/8914046-temporary-chat-faq)).

ChatGPT Business
([called Team until August 2025](https://help.openai.com/en/articles/12111915-chatgpt-business-rename-faq)),
Enterprise, Edu and the API are not used to train OpenAI's models by default,
according to the same help article.

### Does Claude train on your chats?

Since October 2025, Claude Free, Pro and Max users choose whether their chats
are used for training, and that includes Claude Code used on those plans
([Anthropic's announcement](https://www.anthropic.com/news/updates-to-our-consumer-terms)).
The switch is "Help Improve our AI models" under Settings, then Privacy.
Turning it off stops future training runs from using your chats, but
Anthropic says data already in a run that has started, or in a model already
trained, stays there
([Anthropic's privacy centre](https://privacy.claude.com/en/articles/12109829-how-do-i-change-my-model-improvement-privacy-settings)).

Retention follows the same choice. If you allow training, Anthropic may keep
your chats, de-identified, for up to five years in its training pipelines. If
you do not, a chat you delete is removed from its systems within 30 days
([how long Anthropic stores data](https://privacy.claude.com/en/articles/10023548-how-long-do-you-store-my-data)).

Claude for Work (Team and Enterprise) and the API are not used for training
by default ([Anthropic](https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training)).
The exception is feedback: rating a reply lets Anthropic keep the whole
conversation for up to five years and use it for training, and Team and
Enterprise owners can turn rating off.

### Does Microsoft Copilot train on your data?

Signed in with a work or school account, Copilot has what Microsoft calls
enterprise data protection. Prompts, the work content you add to them and
Copilot's replies are not used to train its foundation models, and the
protection applies automatically when you are signed in with that account
([Microsoft](https://support.microsoft.com/en-au/privacy/data-protection-when-using-microsoft-365-copilot-chat-for-work-or-school)).
Your IT admin can audit those prompts. Work accounts come with a Microsoft 365
business plan. On Microsoft 365 Personal and Family, Microsoft says Copilot in
Word, Excel and the other apps does not train on your prompts or files either
([Microsoft](https://support.microsoft.com/office/copilot-in-microsoft-365-apps-for-home-your-data-and-privacy-6f0d8d80-f4bb-4c9f-989e-64a4adfd62e5)),
but there is no admin to set the rules.

On a personal Microsoft account, Microsoft says the updated Copilot app it
released on 18 August 2026 does not train its foundation models on prompts,
replies or files
([Microsoft](https://support.microsoft.com/en-au/privacy/microsoft-copilot/activity-history)).
The older consumer Copilot has training switches under Profile, then Privacy,
that have to be turned off
([privacy controls](https://support.microsoft.com/en-us/microsoft-copilot/microsoft-copilot-privacy-controls)),
and it keeps conversations for 18 months by default
([privacy FAQ](https://support.microsoft.com/en-au/topic/privacy-faq-for-microsoft-copilot-27b3a435-8dc9-4b55-9a4b-58eeb9647a7f)).
If someone in your business uses Copilot at home and at work, the account
they are signed in to decides which rules apply.

### Does Gemini train on your chats?

On a personal Google account, a setting in Gemini History controls whether
your chats train Google's models. Turning it off also stops your future chats
being reviewed by people to improve Gemini. Either way, Google keeps chats
for about two months and people may review them for safety. Reviewed chats
are kept for up to three years even if you delete your history, and Google
asks you not to enter anything confidential you would not want a reviewer to
see ([Gemini Apps Privacy Hub](https://support.google.com/gemini/answer/13594961?hl=en)).

In Google Workspace, Google says your content is not reviewed by people or
used to train models outside your domain without permission
([Workspace privacy hub](https://knowledge.workspace.google.com/admin/gemini/generative-ai-in-google-workspace-privacy-hub?hl=en)).

## Four questions to ask of any AI tool

Training is only one of them. A plan that does not train on your data can
still keep it, store it overseas or let people read it. For any AI tool that
will see client information, ask:

1. Can the provider use it to train its models?
2. How long does the provider keep it, including deleted chats?
3. Can anyone at the provider read it, and when?
4. Where is it stored and processed?

Business plans put the answers in terms an admin can check. On personal
plans each person holds the settings, and the provider can change them.

## Can staff use ChatGPT at work?

Yes, on an account the business controls and with a rule about what goes
in. Trouble usually starts with a free account on someone's phone and a
spreadsheet that needs tidying. Browser extensions and meeting note-takers do
the same thing more quietly, because they read whatever is on the screen or
in the call.

The Office of the Australian Information Commissioner recommends that
businesses do not enter personal information, and sensitive information in
particular, into publicly available AI tools. Its
[guidance on commercially available AI products](https://www.oaic.gov.au/privacy/privacy-guidance-for-organisations-and-government-agencies/guidance-on-privacy-and-the-use-of-commercially-available-ai-products)
suggests turning off features that would disclose personal information,
telling staff not to enter it, and checking regularly instead of setting it
up once and forgetting it. The ACSC adds a habit worth teaching everyone:
remove, anonymise or change personal details before anything goes into an AI
tool.

<blockquote class="pull">
<p>"I have confirmed whether my business' data will be used to train AI models."</p>
<cite>A line from the ACSC's <a href="https://www.cyber.gov.au/business-government/secure-design/artificial-intelligence/artificial-intelligence-for-small-business">checklist for small business</a></cite>
</blockquote>

## Does the Privacy Act apply to your AI use?

Most small businesses are not covered by the Privacy Act because of their
turnover. Some are, whatever their size: health service providers, which
include allied health practices, child care centres and private schools,
businesses that trade in personal information, and anti-money-laundering
reporting entities, for that work
([OAIC](https://www.oaic.gov.au/privacy/privacy-guidance-for-organisations-and-government-agencies/organisations/small-business)).
AUSTRAC's [reforms](https://www.austrac.gov.au/amlctf-reform) have added
accountants, lawyers, conveyancers and real estate agents who provide certain
services to that last group.

If you are covered, the OAIC's guidance above is how it expects you to treat
AI tools, and sending personal information to a provider overseas brings in
APP 8, the rule on cross-border disclosure. Your privacy policy should say
whether information is likely to go overseas, and to which countries where
that is practical. If you are not covered, your clients' contracts and
confidentiality terms may still limit who you share their information with,
and that includes an AI provider.

From 10 December 2026, businesses covered by the Act must also say in their
privacy policy when a computer program, using personal information about
someone, makes or substantially and directly helps make decisions that could
significantly affect their rights or interests
([OAIC](https://www.oaic.gov.au/news/media-centre/new-resources-on-transparency-for-use-of-ai-and-automated-decision-making)).
The rule covers decisions, not training. Still, while the policy is open,
list the AI tools the business uses and what each one sees.

## A one-page AI use policy for staff

Write one page and agree it with the team.

<ol class="flow">
<li><strong>List the tools</strong> Ask everyone what they use, including apps on their phones and browser extensions.</li>
<li><strong>Move work to business accounts</strong> Copilot or Gemini on your work accounts, or a business plan of ChatGPT or Claude. Any personal account still used gets training switched off.</li>
<li><strong>Name what never goes in a chat</strong> Tax file numbers, bank details, health information and passwords. Anything else gets names and details taken out first.</li>
<li><strong>Check it each quarter</strong> The providers change their settings, and the team changes its tools.</li>
</ol>

## How we handle client data

Our [client terms](/legal/client-terms-v1.6.pdf) say we use commercial AI
models, currently Anthropic's Claude, only under business terms that prohibit
the provider training on your data. Under those terms, what we send through
Anthropic's API is not used to train its models, and Anthropic deletes API
inputs and outputs within 30 days unless it has to keep them longer to
enforce its usage policy or comply with the law, as our
[privacy policy](/privacy) sets out. We never put a client's personal
information into a free or consumer AI tool, and where we can, the agents we
build work inside the client's own systems instead of copying the data out
([security standard](/security)).

## Questions people ask

### Does paying for ChatGPT Plus stop it training on our data?

No. Plus and Pro are personal plans. Turn off "Improve the model for
everyone" in Data controls, or move work to ChatGPT Business, which is not
used for training by default.

### If we turn training off, does that remove what we already typed?

It stops future use. Anthropic says data already used in training stays in
the models trained on it, and Microsoft says turning off the older Copilot's
switch excludes future conversations.

### A staff member pasted client details into ChatGPT. What now?

Delete the chat, turn training off on that account, and change any password
or key that was pasted. Write down what was shared, from which account and
when. If the Privacy Act covers you, assess straight away whether it is an
eligible data breach under the
[notifiable data breaches scheme](https://www.oaic.gov.au/privacy/notifiable-data-breaches),
which decides whether you must tell the OAIC and the people affected.

### Is it safe to put client details into AI at all?

On a business plan, with the settings checked, for a job that needs those
details, it can be. If the Privacy Act covers you, use the information only
for the purpose you collected it for, and keep sensitive information out
unless there is a clear need.

### Do we need to tell clients we use AI?

If the Privacy Act covers you, the OAIC's guidance says to update your
privacy policy and notices with clear information about your use of AI, and
from 10 December 2026 the policy must cover significant decisions a program
makes or helps make using personal information. A business that is not
covered can still say it in a line on its website or in its engagement
letter.

Our [automation and AI agents](/services/automation-and-ai-agents) work runs
on business terms, inside the client's own systems where we can, and nothing
goes to people outside the business without a person's approval unless the
client has agreed in writing, after testing, that it can.
