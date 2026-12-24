// Which diagrams are asked for without a click. CodeMie draws them in a browser, or has a service on the web do it,
// and either may load what a code names. So everything in a code has to be known here: its kind, each statement, each
// character. The first thing that isn't, and the diagram waits for the user, though most likely nothing is wrong with
// it. What this holds on to: with what is known, the address of another site can't be written. There is no `//`, no
// colon between two letters but in a plain style, no sign of an address by its number, and no tag but a line break. So
// none of these may be let in anywhere, however harmless the place looks. That is no proof: how a code is read is up to
// Mermaid, and it has read some lines as others than they are taken for here.

/** A letter or a number of any script; but `ﬂ°` is Mermaid's own sign for `&`. */
const L = '(?:(?!ﬂ)[\\p{L}\\p{M}\\p{N}_])';
/** What a label has without quotes. Some signs are plain only before this or that: `#1` is a number, `#1;` a character by
 *  its number; and before a line break in a label a colon ends no `https`, `wss` or `ftp`, nor what ends like these.
 *  A text may be read in one way only here: a line that doesn't fit in the end is tried in all ways, and with two for a
 *  character that is twice the time for each one more. So the characters that are plain anywhere stand in one class. */
const PLAIN = [
  '(?!ﬂ)[\\p{L}\\p{M}\\p{N}_ .,!?\'’‘“”„«»…–—+*=>•→←≤≥≠×°€£✓✗、。，：；！？（）،؟।\\p{Extended_Pictographic}\\p{Emoji_Modifier}\\p{RI}\\u200c\\u200d-]',
  '\\\\n', '<\\/?[bB][rR] ?\\/?>', '<(?=[ =\\d])', ':(?= )', '\\d:(?=\\d)',
  `(?:(?![pPsS])${L}|(?![pPsSwW])${L}[sS]|(?![tT])${L}[pP]):(?=<[bB][rR])`,
  '[;#&](?= )', '#(?=\\d+(?:[ .,:!?)"\\]|]|$))', '[A-Z]&[A-Z](?=[ ,"\\])}|]|$)',
  '\\/(?=\\]| ?[\\p{L}\\p{N}])', '%(?=[ .,;:!?)"\\]|]|$)', '\\$(?=[ \\d(]|$)', '~(?=\\d)',
].join('|');
/** In quotes there are brackets and braces too, but no link of Markdown, `[a](b)` or `[a]: b`, with a line break in it
 *  either; and no two slashes with only a bracket between them. */
const CLOSED = '\\](?!(?:<\\/?[bB][rR] ?\\/?>|\\\\n| )*[(:])';
const MORE = `(?!\\/\\])(?:${PLAIN})|[()|[}]|${CLOSED}|\\/(?=\\{${L})`;
const QUOTED = `"(?:${MORE}|\\{)*"`;
const LABEL = `(?:${QUOTED}|(?:${PLAIN})+)`;
/** What stands behind a colon or a statement's name. Mermaid may end it at a semicolon and read a new statement, which
 *  can go on in the next line. Only what is said in a sequence has one: no statement of that kind has a style. */
const TEXT = `(?:(?!;)(?:${PLAIN})|[()|"])+`;
const SAID = `(?:(?!;)(?:${MORE})|\\{(?!$)|"|":(?=["[{\\d]))+(?:;(?= )(?:${PLAIN})+)?`;
/** The same where Mermaid may read a style instead: a bracket only behind a space, which makes no `url(`. */
const LOOSE = `\\(?(?:(?! \\(|;)(?:${PLAIN})| \\(|[)|"])+`;
const WORDS = `(?:${L}|[ .,!?'’])+`;
/** A name in the code, several of them, and one of several words. */
const ID = `${L}+(?:[./-]${L}+)*`;
const IDS = `${ID}(?:, ?${ID})*`;
const NAME = `${L}+(?:(?: ?[./-] ?| )${L}+)*`;

/** A plain style: colours, sizes and names. `#47;` is a character by its number, for Mermaid. */
const COLOUR = '(?:rgb|hsl)a?\\((?:[\\d .,-]|%(?![\\d%])|deg|\\/ ?(?=[\\d.]))*\\)';
const HEX = '#(?:(?!\\d+;)[\\da-fA-F]{3,8}|0+|[2-9]{3,8})';
const VALUE = '(?:[\\w.-]|%(?![\\w%]))+';
const RULE = `(?:fill|stroke|color|opacity|font|text|background|border|padding|rx|ry)(?:-[a-z]+)*: ?(?:${HEX}|${COLOUR}|${VALUE})(?:(?: |, ?(?=\\d))${VALUE})*(?: ?!important)?`;
const RULES = `${RULE}(?:, ?${RULE})*`;
const WAY = '(?:TB|TD|BT|RL|LR)';
const STYLES = [`(?:classDef|style) ${IDS} ${RULES}`, `linkStyle (?:default|\\d+(?:, ?\\d+)*) ${RULES}`, `class ${IDS} ${ID}`, `direction ${WAY}`];

/** What a box is drawn with, as in `[(Data)]`. */
const BOX = `(?:\\[[[(]?|\\(\\[|\\({1,3}|\\{{1,2}|>)${LABEL}(?:[\\])]?\\]|\\]\\)|\\){1,3}|\\}{1,2})`;
const NODE = `${ID}(?:${BOX})?(?::::${ID})?`;
const LINK = `(?:<?(?:--+[->]|==+[=>]|-\\.+->?|--+[ox](?= ))(?: ?\\|${LABEL}\\|)?|~~~|&(?= )|<?(?:--|==|-\\.) (?:${QUOTED} ?|${WORDS})(?:--+[->]|==+[=>]|\\.+->?))`;
const STATE = `(?:${ID}|\\[\\*\\])(?::::${ID})?`;
/** What a list is of, as in `List~int~` or `List[int]`; and a line between the braces of a class or a table. */
const OF = `~(?!\\d)${ID}(?:, ?${ID})*~`;
const MEMBER = `(?:(?:#(?!\\S*;)|~)?(?:(?!;)(?:${PLAIN})|[()|"]|\\[(?:\\]|${IDS}${CLOSED})|${OF})+|<<${WORDS}>>)`;

/** Statements of a sequence with more than text behind the colon: links, and what Mermaid reads as JSON. */
const DATA = '(?:[lL][iI][nN][kK][sS]?|[pP][rR][oO][pP][eE][rR][tT][iI][eE][sS]|[dD][eE][tT][aA][iI][lL][sS])\\b';

/** The kinds by their first line, each with the statements it can have. */
const KINDS = Object.entries({
  [`(?:graph|flowchart)(?: ${WAY})?`]: [...STYLES, `subgraph (?:${LABEL}|${ID} ?\\[${LABEL}\\])`, 'end', `${NODE}(?: ?${LINK} ?${NODE})*`],
  sequenceDiagram: [
    `(?:create )?(?:participant|actor) ${NAME}(?: as ${TEXT})?`, `(?:activate|deactivate|destroy) ${NAME}`, 'autonumber', `title:? ${TEXT}`,
    `(?!${DATA})${NAME} ?(?:<<)?--?(?:>>?|[x)]) ?[+-]?${NAME} ?: ${SAID}`, `[Nn]ote (?:left of|right of|over) ${NAME}(?:, ?${NAME})? ?: ${SAID}`,
    `(?:loop|alt|else|opt|par|and|critical|option|break)(?: ${TEXT})?`, `box ${WORDS}`, `rect ${COLOUR}`, 'end',
  ],
  'classDiagram(?:-v2)?': [
    ...STYLES, `class ${ID}(?:${OF})?(?:\\[${QUOTED}\\])?(?: ?\\{(?: ${MEMBER} ?\\})?)?`, `<<${WORDS}>> ${ID}`, `${ID} ?: ${MEMBER}`, `note (?:for ${ID} )?${QUOTED}`,
    `${ID}(?:${OF})? ?(?:${QUOTED})? ?(?:<\\||[*o<])?(?:--|\\.\\.)(?:\\|>|[*o>])? ?(?:${QUOTED})? ?${ID}(?:${OF})?(?: ?: ${TEXT})?`,
  ],
  'stateDiagram(?:-v2)?': [
    ...STYLES, `${STATE} ?--> ?${STATE}(?: ?: ${TEXT})?`, `${ID} ?: ${TEXT}`, `state "(?:${PLAIN}|[()|])*" as ${ID}`, `state ${ID}(?: ?\\{| <<(?:choice|fork|join)>>)?`, '\\}', '--',
    `note (?:left|right) of ${ID}(?: ?: ${TEXT})?`,
  ],
  erDiagram: [`${ID}(?:\\[${LABEL}\\])?(?: ?\\{(?: ${MEMBER} ?\\})?)?`, `${ID} [|}][|o](?:--|\\.\\.)[|o][|{] ${ID} : ${TEXT}`],
  gantt: [
    `(?:title|section|excludes) ${TEXT}`, 'dateFormat [YMDTHms]+(?:[ :./-][YMDTHms]+)*', 'axisFormat %[a-zA-Z](?:[ :./-]?%[a-zA-Z])*', 'tickInterval \\w+', `todayMarker (?:off|${RULES})`,
    `${LOOSE}(?: :|: )(?:[\\w ,.-]|\\d:(?=\\d))+`,
  ],
  [`pie(?: showData)?(?: title ${TEXT})?`]: [`title ${TEXT}`, `${QUOTED} ?: ?[\\d.]+`],
  mindmap: [TEXT, `(?:${ID})?${BOX}`],
  journey: [`(?:title|section) ${TEXT}`, `${TEXT}: ?\\d+(?: ?: ${TEXT})?`],
  timeline: [TEXT],
  [`gitGraph(?: ${WAY})?:?`]: [`(?:commit|(?:branch|checkout|switch|merge) ${ID}|cherry-pick)(?: (?:id|tag|msg|type|order|parent):(?: ?${QUOTED}| \\w+))*`],
}).map(([kind, statements]) => [kind, statements.join('|')].map(x => new RegExp(`^(?:${x});?$`, 'u')));
const INSIDE = new RegExp(`^${MEMBER}$`, 'u');
/** A line of a note in a state diagram: Mermaid can end the note before the line that ends it here. */
const NOTED = new RegExp(`^${LOOSE}$`, 'u');
/** A comment has a line of its own, or stands behind a statement: Mermaid may take it for a part of that. */
const COMMENT = new RegExp(`^(?:${TEXT})?$`, 'u');
const BEHIND = new RegExp(`^(?:(?!;)(?:${PLAIN}))*$`, 'u');
/** No line of a plain diagram is longer. How long a line can take grows with more than its length. */
const LONG = 400;

/** Mermaid makes `='a'` of `="a"` in all it takes for a tag, and `<5` is enough for that. Then what is in quotes here
 *  isn't in quotes there, and the other way round. */
const hasTag = code => code.split('>').some(x => { const at = x.search(/<\w/); return at >= 0 && x.includes('="', at); });

/** What CSS loads with. It waits wherever it stands: a text here may be a style for Mermaid. */
const LOADS = /(?:^|[^\p{L}\p{N}_])(?:url|image-set)\(/iu;

/** Whether everything in the code is known. */
export function isKnown(code) {
  if (LOADS.test(code) || hasTag(code)) return false;
  let statement = null;
  /** What ends the lines that are no statements: of a class, a table or a note. */
  let end = '';
  for (const raw of code.split('\n')) {
    if (raw.length > LONG) return false;
    const [line, ...comments] = raw.split(/^[ \t]*%%|[ \t]%% /).map(x => x.replace(/^[ \t]+|[ \t]+$/g, '').replace(/  +/g, ' '));
    if (!comments.every(x => (line ? BEHIND : COMMENT).test(x))) return false;
    if (!line) continue;
    if (end) {
      if (line === end) end = ''; else if (!(end === '}' ? INSIDE : NOTED).test(line)) return false;
    } else if (!statement) {
      statement = KINDS.find(([kind]) => kind.test(line))?.[1];
      if (!statement) return false;
    } else {
      if (!statement.test(line)) return false;
      if (/^note (?:left|right) of [^:]+$/.test(line)) end = 'end note';
      else if (/^(?!state ).*\{$/.test(line)) end = '}';
    }
  }
  return !!statement && !end;
}
