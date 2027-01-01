"""Language, Reading and Literacy and English of Grades 1-7, 9 and 10 (Grade 8 is in grade8.py).
  python3 english.py <folder bow-text> <folder web/src/data/bow>
DepEd's files are check-mark tables for several grades. The outlines below follow them (the marks were read by matrix.py and
compared in every file that holds the same table); every phrase is looked up again in the file of its grade. Ours are only how
the checked parts are grouped into one competency and the days."""
import os, re, sys
import common
from common import save, whole, updated_in
from read_bow import terms, lines_of, blocks, standards

SRC, OUT = sys.argv[1], sys.argv[2]
common.OUT[0] = OUT
warn, index = [], []
GT = ['41', '42', '43', '51', '52', '53', '61', '62', '63']

# A line: 'topic' | statement | item | marks. Lines that start with '-' are the parts of the item above.
E1L = '''
@Interacting with others
Talk about one's personal experiences: | 
- oneself and family | 12
- school | 3
- community | 3
Participate in classroom interactions using verbal and non-verbal responses: |
- Respond to teacher's instructions | 123
- Ask and respond to questions | 123
Interact purposely and participate in conversations and discussions, in pairs, in groups, or in whole-class discussions: |
- Make requests | 123
- Offer information | 123
- Communicate needs | 123
- Clarify information | 123
- Seek help | 123
- Take part in or take turns in conversation or discussion | 123
Use common and socially acceptable expressions (e.g., greetings, leave-taking): |
- Use simple and appropriate personal greetings | 123
- Use familiar terms of address | 123
- Greet and respond appropriately to greetings | 123
Share confidently thoughts, preferences, needs, feelings, and ideas with peers, teachers, and other adults. | 123
@Developing and expressing ideas
Express ideas using a variety of symbols (e.g., drawings, emojis, scribbles): |
- oneself and family | 12
- school | 3
- community | 3
Use words to represent ideas and events: |
- words that represent people, animals and objects, locations (naming words) | 123
- words that represent activities and situations (action words) | 123
- words that represent qualities or attributes (describing words) | 123
Use high-frequency and content-specific words: |
- oneself and family | 12
- School | 3
- Community | 3
Use language to express connections between ideas: |
- Express compare and contrast | 123
- Express cause and effect | 123
- Use time words to relate ideas | 123
Participate in and contribute to group oral language activities (e.g., singing, chanting, sabayang bigkas). | 123
@Appreciating languages
Notice the features (e.g., sounds, intonation, signs) of their first language and other languages in familiar contexts. | 123
Recognize how a change in intonation (volume, pitch) and body language can change the meanings of utterances/expressions: |
- Recognize the difference between statements, questions, commands and exclamations | 123
- Respond to change of tones and cues through facial expressions, gestures and actions | 123
Recognize how language reflects cultural practices and norms: |
- Share about the language(s) spoken at home | 123
- Share words and phrases in their language | 123
- Notice how local names of streets, places and landmarks have origins in their language | 123
- Explore local terms for food and their origins | 123
@Interacting with texts
View and listen to a range of texts for enjoyment and interest. | 123
Recognize icons and symbols in various texts found in familiar contexts (e.g., printed and digital texts, books, magazines, environmental print). | 123
Engage with or respond to a range of texts: |
- View or listen to spoken texts | 123
- Identify a variety of purposes for viewing and listening to texts | 123
- Discuss what is interesting or entertaining in a text | 123
- Express personal preferences | 123
Give reason/s for choosing books/texts for enjoyment and interest. | 123
@Creating texts
Record and report ideas and events using some learnt vocabulary: |
- Note and report main points | 123
- Sequence up to key three (3) key events | 123
- Relate ideas or events to one's experience | 123
Use own words in retelling information from various texts (e.g., legends, fables, and jokes). | 123
Draw and discuss information or ideas from a range of texts (e.g., stories, images, digital texts): |
- Note and describe main points (e.g., main characters and events) | 123
- Sequence up to key three (3) key events | 123
- Infer the character's feelings and traits | 123
- Predict possible endings | 123
- Relate ideas or events to one's experience | 123
'''
E1R = '''
@Phonological awareness
Chant rhymes and poems. | 1
Segment a two to three syllable word into its syllabic parts. | 1
Identify rhyming words in nursery rhymes, poems, and chants. | 1
Say two or three words that rhyme. | 1
Identify initial sounds (vowels, consonants, and semi-vowels, if any). | 1
@Phonics and word study
Produce the sound of the letters of L1. | 123
Identify the letters in L1. | 123
Isolate sounds (consonants and vowels) in a word (beginning and/or ending). | 123
Substitute individual sounds in simple words to make new words. | 123
Sound out words accurately. | 123
@Vocabulary and word knowledge
Use vocabulary referring to self, family, school, community, and environment. | 123
Identify words with different functions (naming and describing words): |
- words that label persons, places, things, animals, actions, situations, ideas, and emotions | 123
- words that describe persons, places, things, animals, actions, situations, ideas, and emotions | 123
Read high-frequency words accurately for meaning. | 123
Read content-specific words (Math, Makabansa, and GMRC) accurately for meaning. | 123
Write words legibly and correctly. | 123
@Book and print knowledge
Recognize environmental print (symbols). | 12
Recognize the parts of the book (cover page, title page, etc.). | 12
Recognize proper eye movement skills in reading: |
- left to right | 12
- top to bottom | 12
- return sweep | 12
@Comprehending and analyzing texts
Read sentences with appropriate speed, accuracy, and expression. | 3
Comprehend stories: ! |
- Note important details in stories (character, setting, and events) | 123
- Sequence events in stories | 123
- Infer the character's feelings and traits | 123
- Predict possible ending | 123
- Relate story events to one's experience | 123
- Identify cause and effect of events | 23
- Identify problem and solution in stories | 3
Comprehend informational text: ! |
- Note significant details in informational texts (list and describe) | 123
- Identify problem and solution | 123
@Creating and composing texts
Narrate one's personal experiences: |
- oneself and family | 12
- school | 3
- community | 3
Use own words in retelling myths, legends, fables, and narrative poems. | 123
Express ideas about: |
- oneself and family | 12
- school | 3
- community | 3
Respond creatively to texts (myths, legends, fables, and narrative poems). | 123
'''
# a, b, c = Grade 2, Terms 1-3; 1, 2, 3 = Grade 3
E23 = '''
@Phonological awareness
Recognize rhymes in chants, poems, and stories heard. | abc
Segment onset and rime. | abc
@Phonics and word study
Identify sight words: |
- Grade 2 level-appropriate | abc
- Grade 3 level-appropriate | 123
Identify alphabet letter names. | a
Read words accurately and automatically according to word patterns (initial, final, medial): |
- CVC words | ab
- CVCe words | bc
- CVVC words | bc
- CVCC words | c1
- CCVC words (clusters and diphthongs) | c1
- VCV words | c12
- VCCV words | c12
@Vocabulary and word knowledge
Identify high-frequency words accurately. | abc123
Use vocabulary referring to: |
- oneself and family | a
- school | b
- community | b
- physical environment | c
- regional themes | 12
- national themes | 3
- content-specific topics | abc123
Use content-specific words: |
- Mathematics (basic symbols and terminologies) | abc123
- Science (basic terminologies) | c123
Identify words with different functions: ! words that label persons, places, things, animals, events, ideas, and emotions (naming words - nouns) |
- common and proper nouns | abc
- gender | abc
Identify words with different functions: words that label actions (doing words - verbs). | abc123
Identify words with different functions: words that describe persons, places, things, animals, events, ideas, and emotions (describing words - adjectives). | abc123
Identify words with different functions: ! words that replace persons, places, things, animals, events, ideas, and emotions |
- personal pronouns | abc123
- interrogative pronouns | bc1
- possessive pronouns | c1
- demonstrative pronouns | c12
Identify the synonyms and antonyms of words. | c123
Read words correctly for meaning (based on word patterns). | abc123
Write words legibly and correctly (based on word patterns). | abc123
Identify roots of high frequency words (nouns, verbs, and adjectives). | 123
@Grammar awareness and grammatical structures
Identify sentences and non-sentences. | abc123
Use simple sentences to express ideas about oneself, family, school, community, physical environment, regional themes, national themes, and content-specific topics. | abc123
Use simple sentences with proper intonation (pitch, juncture, rhythm). | abc123
Sequence words to represent meaning in simple sentences: |
- telling sentences (declarative) | abc123
- asking sentences (interrogative) | abc123
- commanding and requesting sentences (imperative) | bc123
- exclamatory sentences | bc123
Identify the parts of simple sentences: (who/what, what are they doing, when/where/how) ! |
- telling sentences (declarative) | abc123
- asking sentences (interrogative) | abc123
- commanding and requesting sentences (imperative) | bc123
- exclamatory sentences | bc123
Use correct capitalization and punctuation for simple sentences: |
- telling sentences (declarative) | abc123
- asking sentences (interrogative) | abc123
- commanding and requesting sentences (imperative) | bc123
- exclamatory sentences | bc123
Identify in a compound sentence: |
- the two independent clauses in a compound sentence | 123
- the joining word in a compound sentence (coordinating conjunction) | 123
- the doers and the actions in the two clauses | 123
Use correct capitalization and punctuation in compound sentences. | 123
Identify discourse markers for a given text type: |
- time order and procedural | abc123
- description | bc123
- explanation | 123
@Comprehending and analyzing texts
Read grade level sentences with appropriate speed, accuracy, and expression. | abc123
Comprehend stories: Note important elements from stories (characters, setting, events). | abc123
Comprehend stories: ! Sequence events |
- at least 3 events | abc
- at least 4 events | bc
- at least 5 events | 123
Comprehend stories: Identify the problem and solution in stories. | abc123
Comprehend stories: Infer the character's feelings and traits. | abc123
Comprehend stories: Relate story events to one's experience. | abc123
Comprehend stories: Identify cause and effect of events. | abc123
Comprehend stories: Predict possible ending. | abc123
Comprehend stories: Give a summary. | abc123
Comprehend informational texts: ! Note significant details in grade-level informational texts |
- at least 3 details | abc
- at least 4 details | bc
- at least 5 details | 123
Comprehend informational texts: Identify problem and solution. | abc123
Comprehend informational texts: ! Identify text types |
- time order and procedural | abc123
- description | bc123
- explanation | 123
Comprehend informational texts: Draw conclusions. | 123
@Creating and composing texts
Use common expressions and polite greetings appropriate to a given situation. | abc123
Use own words in retelling myths, legends, fables, and narrative poems. | abc123
Express ideas about one's experiences: |
- oneself and family | a
- school | b
- community | b
- physical environment | c
- regional themes | 12
- national themes | 3
- content-specific topics | abc123
Use basic sight words, high frequency, and content-specific words. | abc123
Compose texts to react to the character, setting, or events in a story. | bc123
Compose texts to react to a topic. | bc123
Make a summary of narrative text. | bc123
Express ideas using text types: |
- time order and procedural | bc123
- description | 123
- explanation | 123
'''
# 4*, 5*, 6* = the three terms of the grade
L, I, W = 'Comprehend literary texts: ', 'Comprehend informational texts: ', 'Use words with literal (denotative) and implied (connotative) meanings in sentences: '
C, X = 'Compose appropriate sentences for clarity and coherence: ', 'Express ideas appropriately (age-appropriate, gender-responsive, culture sensitive) for one\'s purpose, context, and target audience: '
VE, VM, ME, MM = 'Identify visual elements: ', 'Derive meaning based on the visual elements: ', 'Identify multimedia elements: ', 'Derive meaning for multimedia elements learned: '
E46 = f'''
@Listening and reading (receptive skills)
{L}noting important elements (story grammar). | 4* 5* 6*
{L}! identifying author's/speaker's point of view |
- first person | 4*
- second person | 4*
- third person (omniscient) | 4*
{L}! sequencing events |
- at least 6 events | 4*
- at least 7 events | 5*
- at least 8 events | 6*
{L}! identifying type of plot |
- sequential | 4* 51
- flashback | 52 53 6*
{L}! analyzing sound devices |
- onomatopoeia | 4* 51
- alliteration | 4* 51
- assonance | 42 43 51
- consonance | 43 51
{L}! analyzing figures of speech to get and clarify meaning |
- simile | 42 43 51
- metaphor | 43 51 52
- personification | 5*
- hyperbole | 52 53 61
- irony | 6*
{L}! inferring |
- setting, theme, genre | 4*
- character's feelings and traits | 5*
- author's purpose, message, target audience | 6*
{L}! making predictions |
- outcomes of events | 4*
- character's possible decision/action | 5*
- possible ending | 6*
{L}drawing conclusions. | 4* 5* 6*
{L}identifying the main idea. | 4* 5* 6*
{L}summarizing story events. | 4* 5* 6*
{L}differentiating fantasy from reality. | 4*
{L}! applying the important story elements to one's schema |
- relating story to one's experiences | 4*
- evaluating possibility of an event happening in real life | 5*
- learning vicariously from the text | 6*
{I}! noting important information through outlining (topic, main idea, supporting details) |
- inductive organization (pyramid) | 4*
- deductive organization (inverted pyramid) | 5*
- inductive-deductive organization (diamond) | 6*
{I}! identifying text types |
- enumeration-description | 41 42
- time order: chronology | 42
- time order: procedural | 42
- recount | 43
- explanation | 5*
- news report | 5*
- persuasive | 6*
{I}! identifying author's purpose |
- entertain | 4* 5* 6*
- inform, explain, describe | 4* 5* 6*
- persuade | 6*
{I}drawing conclusions. | 41 43 5* 6*
{I}making generalizations. | 5* 6*
{I}making a summary. | 4* 5* 6*
{I}distinguishing fact from opinion (statements of facts, opinions, and fact-based statements of opinion). | 42 43 5* 6*
{I}! identifying propaganda technique used to persuade audience to further an idea or agenda |
- name calling or labelling | 61
- glittering generalities | 61
- transfer | 61
- testimonies/testimonials | 62
- plain folks | 62
- bandwagon | 62
- fear | 63
- half-truths or spin | 63
- bad logic/unwarranted extrapolation | 63
- card stacking | 63
@Speaking and writing (productive skills)
{W}! using context clues |
- synonyms | 41
- antonyms | 41
- definition | 42
- exemplification | 42 43
- analogy | 5*
- appositive | 52 53
- general gist/sense | 53
- punctuation | 53 61
{W}using structural analysis: root words. | 4*
{W}! using structural analysis: prefixes |
- un-, in-, il-, ir-, im-, mis-, dis- | 41
- non-, anti-, de-, mal-, sub-, a-, under- | 42
- re-, ex-, super-, inter-, intra-, mid- | 43
- pre-, post-, semi-, over-, fore-, trans- | 43
- uni-, mono-, bi-, tri-, quad-, multi-, poly- | 43
{W}! using structural analysis: suffixes |
- -able, -en, -ful, -ion, -less, -er, -or, ly, -ible, -ness | 41
- -dom, -ity/-ty, -ment, -ship, -wise, al, -age, -ious/-ous | 42
- noun-forming suffixes | 42
- adjective-forming suffixes | 43
- verb-forming suffixes | 51
- adverb-forming suffixes | 52
{W}using structural analysis: compound words. | 41
{W}! using general references (print and online) |
- dictionary | 51
- glossary | 52
- encyclopedia | 53
- almanac | 61
- Directories (acronyms and abbreviations used by organizations) | 62
- handbooks and manuals | 63
Use tone and mood appropriately for one's purpose, context, and target audience: |
- informal | 4*
- formal | 5*
{C}! using subject-verb agreement: number of nouns |
- regular | 41
- irregular | 42 43
{C}! using subject-verb agreement: kinds of nouns |
- mass, count | 41
- collective, concrete, abstract | 42 43 51
- possessive, compound | 51 52
{C}! using subject-verb agreement: subject pronouns |
- personal | 41
- indefinite | 42
- possessive | 42 43
- demonstrative | 43 51
- relative | 51 52
- reflexive | 53
{C}! using kinds of verbs |
- action | 41 42 43
- helping | 42 43 51
- linking (and sense) | 43 51 52
- transitive | 51 52 53
- intransitive | 61 62 63
{C}! using tenses of verbs: simple |
- present | 41 42 43
- past | 41 42 43
- future | 41 42 43
{C}! using tenses of verbs: progressive |
- present | 5*
- past | 5*
- future | 5*
{C}! using tenses of verbs: perfect |
- present | 6*
- past | 6*
- future | 6*
{C}using active and passive voices. | 4*
{C}! using adjectives |
- descriptive/qualitative or attributive | 41
- quantitative/numeral | 42
- degrees of regular adjectives | 42
- degrees of irregular adjectives | 42
- series (quality, size, shape, color) | 43
- series (determiner, quantity, quality, size, shape, color) | 51
{C}using prepositional phrases as adjective (adjectival phrase). | 61
{C}! using adverbs |
- manner | 51
- time | 51
- place | 52
- frequency | 52
- intensity | 52
- degrees of regular adverbs | 53
- degrees of irregular adverbs | 53
- order of adverbs (manner, place, frequency, time, purpose) | 61
{C}using prepositional phrases as adverbs (adverbial phrase). | 62 63
{C}! using complement |
- noun | 5* 6*
- pronoun | 52 53 6*
- adjective | 53 6*
{C}composing complex sentences. | 4*
{C}composing compound-complex sentences. | 5* 6*
Produce text with introduction, body, and conclusion in conveying ideas: |
- using introduction, body, and conclusion | 4*
- giving relevant information on a given topic | 5*
- providing evidence to support information | 6*
{X}! using text types |
- narrative | 4* 5* 6*
- enumeration-description | 41
- time order: chronology | 42
- time order: procedural | 42
- recount | 43
- explanation | 5*
- news report | 5*
- persuasive | 6*
{X}using friendly letters (e.g., excuse, invitation, gratitude, etc.). | 4* 5*
Use appropriate non-verbal cues for clarity of context, purpose, and meaning: |
- using facial expressions | 4* 5* 6*
- using gestures | 4* 5* 6*
- using eye contact | 42 43 5* 6*
- using haptics | 42 43 5* 6*
- using posture | 5* 6*
- using proxemics and blocking | 5* 6*
Fill out forms accurately: |
- personal data forms | 51
- school forms | 51
- bank forms | 52
- composite/government forms | 52
Create simple survey forms based on purpose: |
- personal data information (print) | 61
- open-ended survey forms (print) | 62
- interview survey forms (oral) | 62
- online survey forms (digital) | 63
@Viewing and representing
{VE}! using lines |
- straight | 41
- diagonal and zigzag | 41
- thin, thick, broken, and dotted | 41
{VE}! using shapes |
- geometric | 42
- Organic | 42
- Abstract | 42
{VE}using colors (general meaning of colors). | 43
{VE}using space (three-dimensional, fourdimensional, and proportional). | 43
{VE}using layout (margin, grid, header, slide bar). | 51
{VE}using directionality (linear, overlapping shapes). | 52
{VM}interpreting lines, shapes, and colors used to convey meaning. | 4*
{VM}interpreting images/ideas that are explicitly used to influence viewers (symbolism). | 4*
{VM}interpreting tone and mood (colors, space, layout, directionality). | 5*
{VM}identifying the purpose of the visual text. | 4* 5* 6*
{VM}analyzing how visual elements contribute to the meaning of a text. | 5* 6*
{VM}! interpreting images/ideas that are explicitly used to influence viewers |
- stereotypes on age and gender | 5*
- stereotypes on socio-economic status | 5*
Identify real or make-believe, fact or non-fact images. | 4*
Evaluate cultural appropriateness of visual elements. | 5* 6*
Create a visual text drawn from visual elements learned. | 43 5* 6*
{ME}text (headlines, subtitles, slogans). | 41
{ME}graphics (photographs, drawings, graphs, illustrations, icons, etc.). | 42 43
{ME}audio (dialogue, recorded narration, music, sound effects). | 51
{ME}video (clip, film, tv ads, slide show, etc.). | 52 53 6*
{ME}animation (two-dimensional, three-dimensional). | 6*
{MM}identifying the author's purpose. | 5* 6*
{MM}analyzing how multimedia elements contribute to the meaning of a text. | 6*
{MM}! determining ideas that are explicitly used to influence viewers |
- author's point of view/stand | 6*
- propaganda technique used | 6*
Create a multimedia text drawn from multimedia elements learned. | 53 6*
'''
# 7 8 9 10 = the literary texts of Term 1; 72 73 82 ... 02 03 = the other terms (0 = Grade 10)
V = 'Analyze literary texts as expressions of individual or communal values within '
ALL = '72 73 82 83 92 93 02 03'
E710 = f'''
@Evaluating literary texts
{V}structural context (conflict): |
- character vs. character | 71 81 91 01
- character vs. society | 71 81 91 01
- character vs. nature/environment | 71 81 91 01
- character vs. self | 81 91 01
{V}structural context: |
- character | 71 81 91 01
- characterization | 71 81 91 01
{V}structural context (plot): |
- linear and flashback | 71 81
- parallel | 81 91
- episodic | 91
- in medias res | 01
{V}structural context: spectacle, dialogue, and music. | 91 01
{V}structural context: rhyme and meter. | 71 81 91 01
{V}structural context: |
- diction | 71 81 91 01
- tone and mood | 71 81 91 01
- style | 71 81 91 01
{V}structural context: |
- patterns and motifs | 71 81 91 01
- figures of speech and sound devices | 71 81 91 01
{V}structural context: |
- point of view and narrative techniques | 71 81 91 01
- organic unity | 71 81 91 01
{V}structural context: |
- sign and referent | 91 01
- binary opposition | 91 01
{V[:-1]}: |
- biographical context | 71 81 91 01
- historical context | 71 81 91 01
- sociocultural context | 71 81 91 01
{V}linguistic context (deictic): |
- speaker/narrator and time | 81
- speaker/narrator and place | 81 01
- speaker/narrator and situation | 81 01
{V}linguistic context: |
- co-text | 91 01
- collocation | 91 01
{V[:-1]}: psychological context. | 91 01
Analyze the maxims, universal truths, and philosophies presented in the literary text as a means of valuing other people and their various circumstances in life. | 71 81 91 01
@Publishing an original literary text that reflects culture
Identify one's meaning and purpose in selecting the type of literary text for composition. | 71 81 91 01
Compose literary texts using appropriate structure. | 71 81 91 01
Revise the literary texts for coherence and cohesion. | 71 81 91 01
Publish an original literary text that reflects culture: |
- poem/prose | 71 81
- script for a one-act play | 91
- short film | 01
@Evaluating informational texts
Examine text structures for clarity of meaning and purpose: |
- expository text: sequence/ process | 72
- expository text: comparison-contrast | 72
- expository text: cause and effect | 72
- expository text: problem and solution | 72
- persuasive text | 82
- argumentative text | 92
- news and press releases | 72
- features | 72
- opinion editorials | 82
- sports articles as news, features, and editorials | 83
- science and technology articles as news, features, and editorials | 83
- documentaries and vlogs | 02
- expository essay | 73
- literature review | 93
- research report | 03
Examine linguistic features as tools to achieve organizational efficiency in informational texts: |
- diction and style | {ALL}
- transition devices | {ALL}
- sentence structure and function | {ALL}
Analyze the use of discipline-specific words, voice, technical terms in research, and conceptual, operational, and expanded definition of words. | 73 92 93 03
Examine how visual elements are used as tools to achieve the intended meaning of informational texts: |
- vectors (for scientific, mathematical, or technical topics) and viewpoint | 72 83 02
- technical editing | 72 83 02
- animations | 72 83 02
Extract significant information. | {ALL}
Analyze the real-world issues/occurrences presented in informational texts. | 72 82 83 02
Analyze supporting evidence to validate assertions and counterclaims: |
- factual knowledge | 73 82 92 93 03
- statistical inferences | 73 82 92 93 03
- informed opinion | 73 82 92 93 03
- personal testimony | 73 82 92 93 03
Distinguish facts from claims/opinions: |
- statements of facts | 72
- statements of opinions | 72
- statements of fact-based opinions | 72
- self-evidence | 82 92
- anecdotal evidence | 82 92
- argument from authority | 82 92
- empirical evidence | 82 92
Evaluate claims explicitly or implicitly made in a text: |
- claim of fact | 73 82 83 92
- claim of value | 73 82 83 92
- claim of policy | 73 82 83 92
Analyze propaganda techniques used in informational texts for political correctness: |
- testimonials vs. plain folks | 72
- stereotyping vs. fear appeals | 72
- bandwagon vs. glittering generalities | 82
- transfer propaganda techniques vs. half truths | 82
- name calling vs. card stacking | 92
- ad nauseum propaganda vs. appeal to justice | 92
Analyze persuasive techniques to support an argument: |
- ethos | 82 92
- pathos | 82 92
- logos | 82 92
Draw inferences and conclusions to formulate sound judgment: |
- author's purpose and meaning | {ALL}
- target audience: hypothetical vs. real, experts vs. laypeople, managerial vs. rank and-file | {ALL}
Analyze how non-linear texts represent and/or summarize the contents of informational texts: |
- graphs | 72
- charts | 72
- infographics | 72
- graphical organizers | 72
- photographs | 83
- cartoons/sketches | 83
Determine the veracity of the information presented: |
- credibility of the author | 72 83 02
- accuracy of information | 72 83 02
- relevance | 72 83 02
- timeliness | 72 83 02
- objectivity | 72 83 02
- coverage | 72 83 02
Analyze textual evidence to support an argument/general statement: |
- quoting | {ALL}
- paraphrasing | {ALL}
- summarizing | {ALL}
Assess the quality of journalistic articles based on standard development principles: |
- simplicity and brevity | 72 83 02
- precision | 72 83 02
- objectivity and factuality | 72 83 02
- fairness and balance | 72 83 02
- ethics | 72 83 02
Synthesize significant information. | {ALL}
@Publishing a multimodal informational text
Identify the text type appropriate for one's topic, purpose, and target audience. | {ALL}
Organize significant information using various technique. | {ALL}
Determine one's thesis as the central idea of the paper. | {ALL}
Compose the informational text based on the chosen text type. | {ALL}
Apply multimodal elements appropriate to the chosen text delivery/ies. | {ALL}
Revise the text for coherence. | {ALL}
Revise the text for cohesion (diction, syntax, and style). | {ALL}
Edit the text for textual consistency. | {ALL}
Publish a multimodal informational text for one's purpose and target audience: |
- expository text, news and press releases, and features | 72
- expository essay | 73
- persuasive text | 82
- opinion editorials | 82
- sports and science and technology stories | 83
- argumentative text | 92
- literature review | 93
- documentaries and vlogs | 02
- research report | 03
@Evaluating letters
Analyze distinguishing features of informal and formal correspondences to infer sender's meaning and purpose across modalities: |
- letter of request | 7L
- letter of inquiry | 8L
- letter of complaint | 9L
- letter of application | 0L
Analyze milieus influencing the structure and rhetoric of informal and formal correspondences across modalities: |
- parts and formats | LL
- organizational patterns | LL
- politeness strategies (etiquette) | LL
Examine the sender's voice for clarity of purpose and meaning: |
- diction | LL
- style | LL
- tone and register | LL
- point of view | LL
- sentence structure | LL
Examine how ethics is established in transmitting informal and formal correspondences across modalities. | LL
@Sending letters
Identify one's purpose and meaning in writing letters. | LL
Compose a letter of request. | 7L
Compose a letter of inquiry. | 8L
Compose a letter of complaint. | 9L
Compose a letter of application. | 0L
Revise for coherence and cohesion. | LL
Edit for consistency of diction, style, tone and register, point of view, and grammar. | LL
Send correspondences to communicate with and respond to senders within the bounds of ethics. | LL
'''


def rows_for(table, codes):
    """Competencies of a grade: codes = the marks of its Terms 1, 2, 3."""
    res = {1: [], 2: [], 3: []}
    topic, head = '', None
    items = []
    for l in table.strip().split('\n'):
        if l.startswith('@'):
            topic = l[1:]
            continue
        t, _, m = l.rpartition('|')
        t, m = t.strip(), m.strip()
        part = t.startswith('- ')
        t = t[2:] if part else t
        if part:
            items[-1]['p'].append((t, m))
        else:
            items.append({'topic': topic, 't': t, 'm': m, 'p': []})
    for it in items:
        for n, code in enumerate(codes, 1):
            on = lambda m: any(c in expand(m) for c in code)
            head = it['t'].replace('! ', '').rstrip(': ').replace(' !', '')
            if it['p']:
                ps = [p for p, m in it['p'] if on(m)]
                if not ps:
                    continue
                last = head + ': '
                if len(ps) == 1:
                    c = last + ps[0] + '.'
                else:
                    c = last + '; '.join('(%s) %s' % (chr(97 + i), p) for i, p in enumerate(ps)) + '.'
                res[n].append((it['topic'], c, head, ps))
            elif on(it['m']):
                res[n].append((it['topic'], it['t'].replace('! ', ''), it['t'], []))
    return res


def expand(m):
    if ' ' in m or '*' in m or len(m) == 2:
        out = []
        for x in m.split():
            out += [x[0] + k for k in '123'] if x.endswith('*') else [x]
        return out + (list(m) if re.fullmatch(r'[abc1-3]+', m) else [])
    return list(m)


flat = lambda t: re.sub(r'[^a-z0-9]', '', t.replace('\u200b', '').replace('’', "'").lower())


def build(grade, name, id_, areas, table, codes):
    text = open(os.path.join(SRC, 'grade-%d' % grade, name + '.txt')).read()
    body = flat(re.sub(r'(?m)^\s*(Page \d+ of \d+|Last updated.*|Budget of Work.*|`)$', '', re.sub(r'(?<!\S)(?:\*?[LSRW]\*?|✓|✔|▪)(?!\S)', '', text)))
    got = rows_for(table, codes)
    for t in got:
        for _, c, h, ps in got[t]:
            for x in [p for s in [h] for p in re.split(r': |(?<=context) \(|\)$', s)] + ps:
                k = flat(x)
                k2 = k[3:-3] if len(k) > 20 else k
                if k and k not in body and not all(flat(w) in body for w in re.split(r'[ /-]+', x)):
                    warn.append('%s %d term %d: not in the DepEd file: %s' % (name, grade, t, x))
    std = {}
    for t, ls in terms(lines_of(text)).items():
        cut = next((i for i, l in enumerate(ls) if re.search(r'TEXT FOCI|\bG7\b|GRADE \d|T1\s+T2|^\s*Grade \d\s*$', l)), len(ls))
        ls = [l for l in ls[:cut] if not re.match(r'^\s*(Budget of Work|`)', l)]
        std[t] = standards(blocks([re.sub(r'^(\s*)(Performance|Standard)(\s{2,})(?=\S)', lambda m: m.group(1) + m.group(2) + m.group(3), l) for l in ls]))
    rows = []
    for t in (1, 2, 3):
        cs, ps = whole(std[t], 'cs') if t in std else '', whole(std[t], 'ps') if t in std else ''
        if not cs or not ps:
            warn.append('%s %d term %d: standards: %d %d' % (name, grade, t, len(cs), len(ps)))
        for topic, c, _, _ in got[t]:
            rows.append({'term': t, 'topic': topic, 'competency': c, 'cs': cs, 'ps': ps})
    G = 'Grade %d' % grade
    index.append(save(id_, areas, '%s, %s' % (name, G), updated_in(text), rows, grade=G, term_weeks=10, note='DepEd gives no weeks: teachers group the competencies for each week.'))
    return got


if __name__ == '__main__':
    build(1, 'Language', 'g1-language', ['Language'], E1L, ['1', '2', '3'])
    build(1, 'Reading and Literacy', 'g1-reading', ['Reading and Literacy'], E1R, ['1', '2', '3'])
    build(2, 'English', 'g2-english', ['English'], E23, ['a', 'b', 'c'])
    build(3, 'English', 'g3-english', ['English'], E23, ['1', '2', '3'])
    for g in (4, 5, 6):
        build(g, 'English', 'g%d-english' % g, ['English'], E46, [['%d%d' % (g, t)] for t in (1, 2, 3)])
    LET = {7: 3, 8: 3, 9: 2, 10: 2}
    for g in (7, 9, 10):
        build(g, 'English', 'g%d-english' % g, ['English'], E710, [['%d%d' % (g % 10, t)] + (['LL', '%dL' % (g % 10)] if LET[g] == t else []) for t in (1, 2, 3)])
    common.save_index(index, [])
    print('\n'.join('!! ' + w for w in warn) or 'no warnings')
