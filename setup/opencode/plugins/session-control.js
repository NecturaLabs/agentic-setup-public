// Lets the main agent of an OpenCode session compact it, name it or switch its model or effort by itself: one tool that
// plans the steps, which run once the turn has ended, and a message the agent wrote to itself that carries on.
// Written for OpenCode 2.6.6, whose idle and step hooks are marked experimental.

const STEPS = ['rename', 'compact', 'model', 'effort'];
const FIELDS = [...STEPS, 'resume', 'user_approved'];
const NAME = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,63}$/u;
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/; // all but tab and newline
const MAX_TEXT = 8000;

const DESCRIPTION = `Compact, rename or switch this session yourself, once your current turn has ended. Give any of the steps; they run in this order: rename, compact, model and effort. Then \`resume\` is sent to you as the next message.

- Call it once, last, then end the turn. A second call replaces the plan. A message from the user, or an interruption, cancels it.
- \`resume\` is the only thing that wakes you afterwards. Say where the work stands and the exact next step. It is required for everything but a rename alone.
- A changed model or effort makes the next request read the whole conversation again without the prompt cache. Weigh that cost yourself: in a long conversation, give \`compact\` in the same call and little is left to read.
- The switch holds for this session until you or the user choose another model.`;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    rename: { type: 'string', maxLength: 64, description: 'New name of the session: letters, digits, spaces and . _ -' },
    compact: { type: 'string', maxLength: MAX_TEXT, description: 'Compact the conversation; the text says what the summary must keep' },
    model: { type: 'string', description: 'provider/model, as `opencode models` lists it' },
    effort: { type: 'string', description: 'A variant of the model, such as low, medium or high' },
    resume: { type: 'string', maxLength: MAX_TEXT, description: 'The message you get when the steps are done' },
    user_approved: { type: 'boolean', description: 'True only after the user agreed to this model, where the tool asked for that' },
  },
};

const reason = (error) => String(error?.message ?? error).slice(0, 500);
const named = ({ providerID, id, variant }) => `${providerID}/${id}${variant ? `, effort ${variant}` : ''}`;

// The words of a name with a space around each, so that one name is found in another only as whole words.
const words = (name) => ` ${(name.toLowerCase().match(/[a-z0-9]+/g) ?? []).join(' ')} `;

function refuse(why) {
  throw new Error(`This call plans nothing: ${why}.`);
}

// What can be checked without the session. Throws what the agent is told.
export function parse(args) {
  const unknown = Object.keys(args).find((key) => !FIELDS.includes(key));
  if (unknown !== undefined) refuse(`${JSON.stringify(unknown.slice(0, 40))} is not one of ${FIELDS.join(', ')}`);
  const { rename, compact, model, effort, resume, user_approved: approved } = args;
  if (rename !== undefined && !(typeof rename === 'string' && NAME.test(rename))) {
    refuse('rename must be one line of at most 64 letters, digits, spaces and . _ -, starting with a letter or digit');
  }
  for (const [field, value] of Object.entries({ compact, resume })) {
    if (value === undefined) continue;
    if (typeof value !== 'string' || !value.trim()) refuse(`${field} must be a text that is not empty`);
    if (value.length > MAX_TEXT || CONTROL.test(value)) refuse(`${field} is longer than ${MAX_TEXT} characters or holds control characters`);
  }
  for (const [field, value] of Object.entries({ model, effort })) {
    if (value !== undefined && !(typeof value === 'string' && /^[\w./:@+-]{1,200}$/.test(value))) refuse(`${field} is not a name`);
  }
  if (approved !== undefined && typeof approved !== 'boolean') refuse('user_approved must be true or false');
  const todo = STEPS.filter((step) => args[step] !== undefined);
  if (!todo.length) refuse(`it names none of ${STEPS.join(', ')}`);
  if (resume === undefined && todo.some((step) => step !== 'rename')) refuse('resume is missing, so nothing would wake you afterwards');
  const families = (process.env.SELF_SWITCH_NEEDS_APPROVAL ?? '').split(',').map((f) => f.trim());
  const family = families.find((f) => words(f).trim() && words(model ?? '').includes(words(f)));
  if (family && approved !== true) {
    refuse(`the user wants to be asked before a switch to ${family}. Ask, and call again with user_approved: true only after they agree`);
  }
  const steps = ['rename', 'compact', ...(model !== undefined || effort !== undefined ? ['model'] : [])].filter((step) => step === 'model' || args[step] !== undefined);
  return { rename, compact, model, effort, resume, todo: steps, doing: undefined, done: [], hasCompacted: false };
}

// The model to switch to, or undefined. `current` is the one that served the last request.
export function target({ model, effort }, current, models) {
  if (model === undefined && effort === undefined) return undefined;
  const wanted = model ?? (current && `${current.providerID}/${current.id}`) ?? refuse('the model in use is not known yet, so name one');
  const info = models.find((m) => `${m.providerID}/${m.id}` === wanted);
  if (!info) refuse(`there is no model ${wanted}. \`opencode models\` lists them`);
  const variants = (info.variants ?? []).map((variant) => variant.id);
  if (effort !== undefined && !variants.includes(effort)) {
    refuse(`${wanted} has ${variants.length ? `only the efforts ${variants.join(', ')}` : 'no choice of effort'}`);
  }
  const variant = effort ?? (variants.includes(current?.variant) ? current.variant : undefined);
  return { providerID: info.providerID, id: info.id, ...(variant && { variant }) };
}

export default {
  id: 'session-control',

  async setup(ctx) {
    const plans = new Map(); // by session
    const notes = new Map(); // what the agent reads with its next request, by session
    const inUse = new Map(); // the model that served the last request, by session

    const list = (answer) => answer.data ?? answer;

    function drop(sessionID, why) {
      const plan = plans.get(sessionID);
      if (!plan) return;
      plans.delete(sessionID);
      const done = plan.done.map((line) => `\n- ${line}`).join('');
      const doing = plan.doing ? `\n- was under way: ${plan.doing}` : '';
      notes.set(sessionID, `The session-control plan was dropped because ${why}.${done}${doing}\nNothing else of it ran${plan.resume ? ', and your resume message was not sent' : ''}.`);
    }

    async function plan(args, { sessionID, messageID }) {
      const next = parse(args);
      if ((await ctx.session.get({ sessionID })).parentID) refuse('only the main conversation can use this tool, not a subagent');
      next.before = inUse.get(sessionID);
      next.to = target(next, next.before, list(await ctx.model.list()));
      next.messageID = messageID;
      const isReplaced = plans.has(sessionID);
      plans.set(sessionID, next);
      const steps = [...STEPS.filter((step) => next[step] !== undefined), ...(next.resume ? ['resume'] : [])].join(', ');
      const cost = next.to && next.compact === undefined
        ? '\nWithout `compact`, the next request reads this whole conversation again without the prompt cache, which is slow and costly when it is long. To avoid that, call again now with `compact` as well.'
        : '';
      return { content: `${isReplaced ? 'This replaces the plan you made before.\n' : ''}Planned for the end of this turn: ${steps}. End the turn now.${cost}` };
    }

    await ctx.tool.transform((editor) =>
      editor.add({
        name: 'session_control_after_turn',
        description: DESCRIPTION,
        input: SCHEMA,
        options: { codemode: false },
        async execute(args, context) {
          try {
            return await plan(args, context);
          } catch (error) {
            throw plans.has(context.sessionID) ? new Error(`${reason(error)} The plan you made before still stands.`) : error;
          }
        },
      }),
    );

    await ctx.session.hook('context', (event) => void inUse.set(event.sessionID, event.model));

    // The user comes first. What this plugin sends is not a prompt and does not pass here.
    await ctx.session.hook('prompt', ({ sessionID }) => drop(sessionID, 'the user sent a message first'));

    // After an interruption or a failure the idle hook does not run, and a later wake-up must not find the plan.
    void (async () => {
      const types = ['session.execution.interrupted', 'session.execution.failed', 'session.deleted'];
      for await (const { type, data } of ctx.event.subscribe({ types })) {
        drop(data.sessionID, type.endsWith('interrupted') ? 'the turn was interrupted' : 'the turn failed');
        if (type === 'session.deleted') for (const map of [notes, inUse]) map.delete(data.sessionID);
      }
    })().catch(() => {}); // the stream ends with the plugin

    await ctx.session.hook('experimental.step', (event) => {
      const text = notes.get(event.sessionID);
      if (text === undefined) return;
      notes.delete(event.sessionID);
      event.messages.push({ text });
    });

    await ctx.session.hook('compaction', (event) => {
      const current = plans.get(event.sessionID);
      if (current?.doing === 'compact') event.system.push({ type: 'text', text: `The agent whose conversation this is asks that the summary keeps:\n${current.compact}` });
    });

    const work = {
      async rename(sessionID, { rename: title }) {
        await ctx.session.update({ sessionID, title });
        return `rename: ${title}`;
      },

      // Runs a second time after the compaction, to see how it went.
      async compact(sessionID, current) {
        if (!current.hasCompacted) {
          current.hasCompacted = true;
          await ctx.session.compact({ sessionID });
          return undefined;
        }
        const last = list(await ctx.session.context({ sessionID })).findLast((message) => message.type === 'compaction');
        if (last?.status !== 'completed') throw new Error(last?.error?.message ?? 'OpenCode recorded no summary');
        return 'compact: done';
      },

      async model(sessionID, { to, before }) {
        const { model: chosen } = await ctx.session.get({ sessionID });
        if (chosen && before && named(chosen) !== named(before)) return `model: left alone, because the user chose ${named(chosen)} meanwhile`;
        await ctx.session.switchModel({ sessionID, model: to });
        return `model: now ${named(to)}`;
      },
    };

    // Runs when the turn has ended and nothing is waiting, and again after a compaction it asked for. Each `await` can
    // let a message or an interruption in, which takes the plan away.
    await ctx.session.hook('experimental.idle', async ({ sessionID }) => {
      const current = plans.get(sessionID);
      if (!current) return;
      const isDropped = () => plans.get(sessionID) !== current;
      if (!current.hasCompacted) {
        // A message that was waiting before the call has been answered by now, and the plan is out of date.
        const messages = list(await ctx.session.context({ sessionID }));
        const call = messages.findIndex((message) => message.id === current.messageID);
        if (messages.slice(call + 1).some((message) => message.type === 'user')) drop(sessionID, 'the user sent a message first');
        if (isDropped()) return;
      }
      while (current.todo.length) {
        const [step] = current.todo;
        current.doing = step;
        let line;
        try {
          line = await work[step](sessionID, current);
          if (line === undefined) return;
        } catch (error) {
          line = `${step} failed: ${reason(error)}`;
        }
        if (isDropped()) return;
        current.doing = undefined;
        current.todo.shift();
        current.done.push(line);
      }
      plans.delete(sessionID);
      if (current.resume === undefined) return;
      const text = `Session control:\n${current.done.map((line) => `- ${line}`).join('\n')}\n\nYour own message for this moment:\n${current.resume}`;
      await ctx.session.synthetic({ sessionID, text, description: 'Session control: carrying on' });
    });
  },
};
