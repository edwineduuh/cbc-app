"""Starter curriculum for StadiSpace Code. Admins add and edit lessons in the
panel; this only seeds an empty database. Every lesson carries its reference
solution so tests can prove each one is solvable.

Payload shapes
  maze:   {story, grid[], dir, blocks[], par, solution(program)}
  python: {intro, example, task, starter, tests[], hints[], solution}
          tests: {"type": "output", "input": "...", "expect": "..."}   whole output must match
                 {"type": "contains", "input": "...", "expect": "..."}
                 {"type": "assert", "input": "...", "code": "assert ...", "msg": "..."}
                 {"type": "code_has", "pattern": "regex", "msg": "..."}
  web:    {intro, task, html, css, js, checks[], hints[], solution{html,css,js}}
          checks run in order inside the preview; actions have no msg:
                 {"type": "exists", "selector", "msg"}  {"type": "text", "selector", "contains"|"nonempty", "msg"}
                 {"type": "count", "selector", "min", "msg"}  {"type": "style", "selector", "prop", "not", "msg"}
                 {"type": "attr", "selector", "attr", "msg"}
                 {"type": "fill", "selector", "value"}  {"type": "click", "selector"}
"""

from .maze import count_blocks

M, L, R = {"op": "move"}, {"op": "left"}, {"op": "right"}


def rep(n, *body):
    return {"op": "repeat", "n": n, "body": list(body)}


def whl(cond, *body):
    return {"op": "while", "cond": cond, "body": list(body)}


def iff(cond, body, other=()):
    return {"op": "if", "cond": cond, "body": list(body), "else": list(other)}


FOLLOW = [whl("not_goal", iff("path_ahead", [M], [iff("path_left", [L], [R])]))]
BASIC = ["move", "left", "right"]

MAZES = [
    # ── Sequences ──
    {"title": "First steps", "unit": "Moving", "story": "Bolt the robot needs to reach the flag. Snap 'move' blocks together and press Run.",
     "grid": ["#######", "#S...G#", "#######"], "dir": "E", "blocks": ["move"], "solution": [M, M, M, M]},
    {"title": "Turn the corner", "unit": "Moving", "story": "Robots can't walk through walls. Use 'turn right' to face the new path.",
     "grid": ["######", "#S..##", "###.##", "###G##", "######"], "dir": "E", "blocks": BASIC, "solution": [M, M, R, M, M]},
    {"title": "Up and over", "unit": "Moving", "story": "This time the flag is up. Which way should Bolt turn?",
     "grid": ["######", "###G##", "###.##", "#S..##", "######"], "dir": "E", "blocks": BASIC, "solution": [M, M, L, M, M]},
    {"title": "The U-bend", "unit": "Moving", "story": "Two turns this time. Plan the whole trip before you run it.",
     "grid": ["#######", "#S...##", "####.##", "#G...##", "#######"], "dir": "E", "blocks": BASIC,
     "solution": [M, M, M, R, M, M, R, M, M, M]},
    {"title": "Zig-zag", "unit": "Moving", "story": "Lots of turns! Notice how the same moves keep coming back...",
     "grid": ["#######", "#S.####", "##..###", "###..##", "####G##", "#######"], "dir": "E", "blocks": BASIC,
     "solution": [M, R, M, L, M, R, M, L, M, R, M]},
    # ── Loops ──
    {"title": "Repeat it!", "unit": "Loops", "story": "Nine moves? Coders don't repeat themselves. Put ONE move inside a 'repeat' block.",
     "grid": ["############", "#S........G#", "############"], "dir": "E", "blocks": ["move", "repeat"], "solution": [rep(9, M)]},
    {"title": "Staircase", "unit": "Loops", "story": "The stairs repeat a pattern. Find it, then repeat it.",
     "grid": ["########", "#S.#####", "##..####", "###..###", "####..##", "#####G##", "########"], "dir": "E",
     "blocks": BASIC + ["repeat"], "solution": [rep(4, M, R, M, L)]},
    {"title": "Gem stairs", "unit": "Loops", "story": "Same stairs, but now grab every gem on the way. Bolt picks gems up by walking over them.",
     "grid": ["########", "#S*#####", "##.*####", "###.*###", "####.*##", "#####G##", "########"], "dir": "E",
     "blocks": BASIC + ["repeat"], "solution": [rep(4, M, R, M, L)]},
    {"title": "The square", "unit": "Loops", "story": "A loop inside a loop! Move 3, turn, and do that again and again.",
     "grid": ["#######", "#S...##", "####.##", "####.##", "#G...##", "#######"], "dir": "E", "blocks": BASIC + ["repeat"],
     "solution": [rep(3, rep(3, M), R)]},
    {"title": "Big steps", "unit": "Loops", "story": "Bigger stairs: two steps along, two steps down. Can you do it in 7 blocks?",
     "grid": ["##########", "#S..######", "###.######", "###...####", "#####.####", "#####...##", "#######.##", "#######G##",
              "##########"], "dir": "E", "blocks": BASIC + ["repeat"], "solution": [rep(3, M, M, R, M, M, L)]},
    {"title": "Detour for a gem", "unit": "Loops", "story": "The gem is off the path. Grab it, come back, then reach the flag.",
     "grid": ["#######", "#S..G##", "###*###", "#######"], "dir": "E", "blocks": BASIC + ["repeat"],
     "solution": [M, M, R, M, rep(2, R), M, R, M]},
    # ── Conditions ──
    {"title": "Until you get there", "unit": "Smart robots", "story": "A 'while' block keeps going until the goal. You don't even need to count!",
     "grid": ["###############", "#S............G#", "###############"], "dir": "E", "blocks": ["move", "while"],
     "solution": [whl("not_goal", M)]},
    {"title": "Look before you leap", "unit": "Smart robots", "story": "'If path ahead' lets Bolt decide: move when it's clear, turn when it's not.",
     "grid": ["#########", "#S.....##", "######.##", "##G....##", "#########"], "dir": "E", "blocks": BASIC + ["while", "if"],
     "solution": [whl("not_goal", iff("path_ahead", [M], [R]))]},
    {"title": "Left or right?", "unit": "Smart robots", "story": "Turns both ways now. Nest an 'if' inside an 'if' so Bolt picks the right turn.",
     "grid": ["##########", "#S..######", "###.######", "###....###", "######.###", "##G....###", "##########"], "dir": "E",
     "blocks": BASIC + ["while", "if"], "solution": FOLLOW},
    {"title": "Gem hunter", "unit": "Smart robots", "story": "A twisty path full of gems. One smart program can handle it all.",
     "grid": ["###########", "#S.*.######", "####.######", "####.*..###", "#######.###", "##G*...*###", "###########"],
     "dir": "E", "blocks": BASIC + ["while", "if"], "solution": FOLLOW},
    {"title": "The long snake", "unit": "Smart robots", "story": "The final maze. Your smart robot from before should still work. Does it?",
     "grid": ["#########", "#S......#", "#######.#", "#.......#", "#.#######", "#G#######", "#########"], "dir": "E",
     "blocks": BASIC + ["while", "if", "repeat"], "solution": FOLLOW},
]
for _m in MAZES:
    _m["par"] = count_blocks(_m["solution"])


def out(expect, inp=""):
    return {"type": "output", "input": inp, "expect": expect}


PYTHON = [
    # ── Say hello ──
    {"title": "Hello, World!", "unit": "Say hello",
     "intro": "Every coder's first program prints a message. In Python, `print()` shows whatever you put inside the brackets. Text goes inside quotes.",
     "example": 'print("Jambo!")', "task": "Make your program print exactly: Hello, World!",
     "starter": "# Type your code below\n", "tests": [out("Hello, World!")], "hints": ["Text needs quotes: print(\"...\")"],
     "solution": 'print("Hello, World!")'},
    {"title": "Many lines", "unit": "Say hello",
     "intro": "Each `print()` starts a new line. Programs run from top to bottom.",
     "example": 'print("Line one")\nprint("Line two")',
     "task": "Print these three lines, in this order:\nJambo\nI am learning Python\nLet's go!",
     "starter": "", "tests": [out("Jambo\nI am learning Python\nLet's go!")],
     "hints": ["Use three print() lines.", "Let's has an apostrophe, so wrap it in double quotes."],
     "solution": 'print("Jambo")\nprint("I am learning Python")\nprint("Let\'s go!")'},
    {"title": "Python the calculator", "unit": "Say hello",
     "intro": "Python can do maths. Numbers don't need quotes. Use + - * / and brackets.",
     "example": "print(2 + 3)\nprint(10 * 4)",
     "task": "Make Python work out 125 + 375 on one line and 12 * 12 on the next. Don't type the answers yourself!",
     "starter": "", "tests": [out("500\n144"), {"type": "code_has", "pattern": r"125\s*\+\s*375", "msg": "Let Python add 125 + 375."},
                              {"type": "code_has", "pattern": r"12\s*\*\s*12", "msg": "Let Python multiply 12 * 12."}],
     "hints": ["print(125 + 375)"], "solution": "print(125 + 375)\nprint(12 * 12)"},
    # ── Variables ──
    {"title": "Boxes called variables", "unit": "Variables",
     "intro": "A variable is a named box that holds a value. `=` puts the value in. An f-string lets you drop variables into text with {curly brackets}.",
     "example": 'team = "Harambee Stars"\ngoals = 3\nprint(f"{team} scored {goals}")',
     "task": 'Make a variable fruit = "mango" and count = 5, then print: I have 5 mangos (use the variables!)',
     "starter": "fruit = \ncount = \n", "tests": [out("I have 5 mangos"),
                                                  {"type": "assert", "code": "assert fruit == 'mango' and count == 5", "msg": "fruit should be \"mango\" and count should be 5."},
                                                  {"type": "code_has", "pattern": r"\{\s*count\s*\}", "msg": "Put {count} inside an f-string."}],
     "hints": ['print(f"I have {count} {fruit}s")'], "solution": 'fruit = "mango"\ncount = 5\nprint(f"I have {count} {fruit}s")'},
    {"title": "Ask a question", "unit": "Variables",
     "intro": "`input()` waits for the user to type something and gives it back as text. Save it in a variable.",
     "example": 'town = input()\nprint("You live in " + town)',
     "task": "Read a name with input() and print: Hello, NAME! (with the real name)",
     "starter": "name = input()\n", "tests": [out("Hello, Wanjiru!", "Wanjiru"), out("Hello, Otieno!", "Otieno")],
     "hints": ['Join text with +: "Hello, " + name + "!"'], "solution": 'name = input()\nprint("Hello, " + name + "!")'},
    {"title": "Adding machine", "unit": "Variables",
     "intro": "input() always gives text. To do maths, turn it into a whole number with `int()`.",
     "example": "age = int(input())\nprint(age + 1)",
     "task": "Read two whole numbers (one per line) and print their sum.",
     "starter": "", "tests": [out("7", "3\n4"), out("8", "10\n-2"), out("1000", "999\n1")],
     "hints": ["a = int(input())", "Read b the same way, then print(a + b)."], "solution": "a = int(input())\nb = int(input())\nprint(a + b)"},
    {"title": "Duka till", "unit": "Variables",
     "intro": "Real programs mix text and numbers. Work out the answer, then print it inside a sentence.",
     "example": 'price = 40\nprint(f"That costs KES {price * 2}")',
     "task": "Read the price of one item, then how many were bought. Print: Total: KES 450 (for 150 and 3).",
     "starter": "", "tests": [out("Total: KES 450", "150\n3"), out("Total: KES 1200", "60\n20")],
     "hints": ["Multiply price by quantity.", 'print(f"Total: KES {total}")'],
     "solution": 'price = int(input())\nqty = int(input())\nprint(f"Total: KES {price * qty}")'},
    # ── Decisions ──
    {"title": "If this, then that", "unit": "Decisions",
     "intro": "`if` runs code only when something is true. `else` runs when it isn't. The indented lines belong to the if.",
     "example": 'marks = 72\nif marks >= 50:\n    print("Pass")\nelse:\n    print("Try again")',
     "task": "Read an age. Print Adult if it is 18 or more, otherwise print Young.",
     "starter": "age = int(input())\n", "tests": [out("Adult", "20"), out("Young", "12"), out("Adult", "18")],
     "hints": [">= means 'greater than or equal to'.", "Don't forget the colon : and the indent."],
     "solution": 'age = int(input())\nif age >= 18:\n    print("Adult")\nelse:\n    print("Young")'},
    {"title": "Grade machine", "unit": "Decisions",
     "intro": "`elif` checks another condition when the first was false. Python stops at the first one that's true.",
     "example": 'temp = 31\nif temp > 30:\n    print("Hot")\nelif temp > 20:\n    print("Warm")\nelse:\n    print("Cold")',
     "task": "Read a mark. Print A for 80 and above, B for 60-79, C for 40-59, otherwise D.",
     "starter": "mark = int(input())\n", "tests": [out("A", "85"), out("B", "60"), out("C", "45"), out("D", "12"), out("A", "80")],
     "hints": ["Check the biggest first: if mark >= 80 ... elif mark >= 60 ..."],
     "solution": 'mark = int(input())\nif mark >= 80:\n    print("A")\nelif mark >= 60:\n    print("B")\nelif mark >= 40:\n    print("C")\nelse:\n    print("D")'},
    {"title": "Even or odd?", "unit": "Decisions",
     "intro": "`%` gives the remainder after dividing. A number is even when `n % 2` is 0.",
     "example": "print(17 % 5)   # 2", "task": "Read a number and print Even or Odd.",
     "starter": "", "tests": [out("Even", "8"), out("Odd", "7"), out("Even", "0")],
     "hints": ["if n % 2 == 0:  (two equals signs to compare)"],
     "solution": 'n = int(input())\nif n % 2 == 0:\n    print("Even")\nelse:\n    print("Odd")'},
    # ── Loops ──
    {"title": "Count to ten", "unit": "Loops",
     "intro": "A `for` loop repeats code. `range(1, 11)` gives the numbers 1 to 10 (the end is not included).",
     "example": "for i in range(3):\n    print(\"Hip hip hooray!\")",
     "task": "Print the numbers 1 to 10, one per line, using a loop.",
     "starter": "", "tests": [out("\n".join(str(i) for i in range(1, 11))), {"type": "code_has", "pattern": r"\bfor\b", "msg": "Use a for loop."}],
     "hints": ["for i in range(1, 11):", "    print(i)"], "solution": "for i in range(1, 11):\n    print(i)"},
    {"title": "Times table", "unit": "Loops",
     "intro": "Loops plus f-strings make long outputs in a few lines.",
     "example": 'for i in range(1, 4):\n    print(f"2 x {i} = {2 * i}")',
     "task": "Read a number n and print its times table from 1 to 10 like: 7 x 1 = 7",
     "starter": "n = int(input())\n", "tests": [out("\n".join(f"7 x {i} = {7 * i}" for i in range(1, 11)), "7"),
                                              out("\n".join(f"12 x {i} = {12 * i}" for i in range(1, 11)), "12")],
     "hints": ['print(f"{n} x {i} = {n * i}")'],
     "solution": 'n = int(input())\nfor i in range(1, 11):\n    print(f"{n} x {i} = {n * i}")'},
    {"title": "Countdown", "unit": "Loops",
     "intro": "A `while` loop keeps going as long as its condition is true. Change the variable inside, or it never stops!",
     "example": "n = 3\nwhile n > 0:\n    print(n)\n    n = n - 1",
     "task": "Read n, count down from n to 1, then print Blast off!",
     "starter": "", "tests": [out("3\n2\n1\nBlast off!", "3"), out("1\nBlast off!", "1"),
                              {"type": "code_has", "pattern": r"\bwhile\b", "msg": "Use a while loop."}],
     "hints": ["while n > 0:", "Print Blast off! after the loop (no indent)."],
     "solution": 'n = int(input())\nwhile n > 0:\n    print(n)\n    n = n - 1\nprint("Blast off!")'},
    {"title": "Add them all up", "unit": "Loops",
     "intro": "Keep a running total: start at 0 and add to it every time round the loop.",
     "example": "total = 0\nfor x in range(1, 4):\n    total = total + x\nprint(total)   # 6",
     "task": "Read n and print the sum of all the numbers from 1 to n.",
     "starter": "", "tests": [out("5050", "100"), out("1", "1"), out("55", "10")],
     "hints": ["range(1, n + 1) includes n."], "solution": "n = int(input())\ntotal = 0\nfor i in range(1, n + 1):\n    total += i\nprint(total)"},
    # ── Lists ──
    {"title": "Lists of things", "unit": "Lists",
     "intro": "A list holds many values in order: `[3, 7, 1]`. `max()`, `min()`, `sum()` and `len()` work on lists.",
     "example": "goals = [2, 0, 3]\nprint(max(goals))\nprint(len(goals))",
     "task": "Using the scores list, print the highest score, the lowest score, then the average rounded to 1 decimal place - each on its own line.",
     "starter": "scores = [72, 85, 64, 90, 58]\n", "tests": [out("90\n58\n73.8")],
     "hints": ["round(sum(scores) / len(scores), 1)"],
     "solution": "scores = [72, 85, 64, 90, 58]\nprint(max(scores))\nprint(min(scores))\nprint(round(sum(scores) / len(scores), 1))"},
    {"title": "Loop through a list", "unit": "Lists",
     "intro": "`for item in my_list:` visits every item in turn.",
     "example": 'for city in ["Nairobi", "Kisumu"]:\n    print(city)',
     "task": "Greet every name in the list: Hello, Achieng! then Hello, Baraka! and so on.",
     "starter": 'names = ["Achieng", "Baraka", "Chebet", "Dalmas"]\n',
     "tests": [out("Hello, Achieng!\nHello, Baraka!\nHello, Chebet!\nHello, Dalmas!")],
     "hints": ['for name in names:\n    print(f"Hello, {name}!")'],
     "solution": 'names = ["Achieng", "Baraka", "Chebet", "Dalmas"]\nfor name in names:\n    print(f"Hello, {name}!")'},
    {"title": "Top scorers", "unit": "Lists",
     "intro": "`.append()` adds to a list. Build a new list with only the items you want.",
     "example": "big = []\nfor x in [4, 60, 9, 75]:\n    if x > 50:\n        big.append(x)\nprint(big)",
     "task": "The first line says how many marks follow. Read them all, then print how many are above 50.",
     "starter": "", "tests": [out("2", "4\n40\n65\n51\n50"), out("0", "2\n10\n20"), out("3", "3\n99\n88\n77")],
     "hints": ["n = int(input()) then a for loop that reads n more numbers.", "> 50 means 50 itself doesn't count."],
     "solution": "n = int(input())\ncount = 0\nfor _ in range(n):\n    if int(input()) > 50:\n        count += 1\nprint(count)"},
    # ── Functions ──
    {"title": "Make your own command", "unit": "Functions",
     "intro": "`def` makes a function: a mini-program with a name. `return` sends the answer back.",
     "example": "def double(x):\n    return x * 2\n\nprint(double(21))",
     "task": "Write a function greet(name) that RETURNS the text Hello, NAME! (don't print inside it).",
     "starter": "def greet(name):\n    \n", "tests": [
         {"type": "assert", "code": "assert greet('Amina') == 'Hello, Amina!'", "msg": "greet('Amina') should return 'Hello, Amina!'"},
         {"type": "assert", "code": "assert greet('Kip') == 'Hello, Kip!'", "msg": "greet('Kip') should return 'Hello, Kip!'"}],
     "hints": ['return "Hello, " + name + "!"'], "solution": 'def greet(name):\n    return "Hello, " + name + "!"'},
    {"title": "Shape helpers", "unit": "Functions",
     "intro": "Functions can take several inputs, and return True or False.",
     "example": "def is_big(n):\n    return n > 100",
     "task": "Write area(length, width) that returns the area of a rectangle, and is_square(length, width) that returns True when the sides are equal.",
     "starter": "def area(length, width):\n    \n\ndef is_square(length, width):\n    \n", "tests": [
         {"type": "assert", "code": "assert area(4, 5) == 20", "msg": "area(4, 5) should be 20"},
         {"type": "assert", "code": "assert is_square(3, 3) is True and is_square(3, 4) is False", "msg": "is_square(3, 3) should be True and is_square(3, 4) False"}],
     "hints": ["return length * width", "return length == width"],
     "solution": "def area(length, width):\n    return length * width\n\ndef is_square(length, width):\n    return length == width"},
    {"title": "Word tricks", "unit": "Functions",
     "intro": "Text has superpowers: `.upper()`, `.lower()`, `len()`, and `word[::-1]` reverses it.",
     "example": 'w = "Kenya"\nprint(w.upper(), w[::-1])',
     "task": "Write is_palindrome(word) that returns True if the word reads the same backwards (ignore capital letters).",
     "starter": "def is_palindrome(word):\n    \n", "tests": [
         {"type": "assert", "code": "assert is_palindrome('level') and is_palindrome('Racecar')", "msg": "'level' and 'Racecar' are palindromes"},
         {"type": "assert", "code": "assert not is_palindrome('python')", "msg": "'python' is not a palindrome"}],
     "hints": ["Make it lower case first: w = word.lower()", "return w == w[::-1]"],
     "solution": "def is_palindrome(word):\n    w = word.lower()\n    return w == w[::-1]"},
    {"title": "Guess the number", "unit": "Functions",
     "intro": "Put it all together: a function that makes decisions. This is the brain of a real game.",
     "example": "def judge(score):\n    if score > 50:\n        return 'Win'\n    return 'Lose'",
     "task": "Write check(guess, secret) that returns Too low, Too high or Correct!",
     "starter": "def check(guess, secret):\n    \n", "tests": [
         {"type": "assert", "code": "assert check(3, 7) == 'Too low'", "msg": "check(3, 7) should be 'Too low'"},
         {"type": "assert", "code": "assert check(9, 7) == 'Too high'", "msg": "check(9, 7) should be 'Too high'"},
         {"type": "assert", "code": "assert check(7, 7) == 'Correct!'", "msg": "check(7, 7) should be 'Correct!'"}],
     "hints": ["Use if / elif / else and return a different text in each."],
     "solution": "def check(guess, secret):\n    if guess < secret:\n        return 'Too low'\n    elif guess > secret:\n        return 'Too high'\n    return 'Correct!'"},
]

BUILD = [
    {"kind": "web", "title": "My first web page", "unit": "Web pages",
     "intro": "Every website is HTML: tags in angle brackets. <h1> is a big heading, <p> is a paragraph. The preview updates as you type.",
     "task": "Give the page an <h1> with your name and a <p> that says something about you.",
     "html": "<!-- Write your page here -->\n", "css": "", "js": "",
     "checks": [{"type": "text", "selector": "h1", "nonempty": True, "msg": "Add an <h1> with some text."},
                {"type": "text", "selector": "p", "nonempty": True, "msg": "Add a <p> paragraph with some text."}],
     "hints": ["<h1>Amani Otieno</h1>", "<p>I love football and maths.</p>"],
     "solution": {"html": "<h1>Amani</h1>\n<p>I love building things.</p>", "css": "", "js": ""}},
    {"kind": "web", "title": "Make it stylish", "unit": "Web pages",
     "intro": "CSS styles HTML. A rule picks elements, then sets properties: `h1 { color: tomato; }`.",
     "task": "Give the page a background colour, make the <h1> a colour other than black, and change the font.",
     "html": "<h1>My page</h1>\n<p>Styled with CSS.</p>\n", "css": "body {\n  \n}\n", "js": "",
     "checks": [{"type": "style", "selector": "body", "prop": "background-color", "not": "rgba(0, 0, 0, 0)", "msg": "Set a background-color on body."},
                {"type": "style", "selector": "h1", "prop": "color", "not": "rgb(0, 0, 0)", "msg": "Give the h1 a color."},
                {"type": "style", "selector": "body", "prop": "font-family", "not": "\"Times New Roman\"", "msg": "Set a font-family on body."}],
     "hints": ["body { background-color: #FFF4D6; font-family: sans-serif; }", "h1 { color: #7C3AED; }"],
     "solution": {"html": "<h1>My page</h1><p>Styled.</p>", "css": "body{background-color:#FFF4D6;font-family:sans-serif}h1{color:#7C3AED}", "js": ""}},
    {"kind": "web", "title": "Lists and links", "unit": "Web pages",
     "intro": "<ul> makes a bullet list; each item is an <li>. <a href=\"...\"> makes a link.",
     "task": "Make a list of at least 3 favourite things and add a link to any website.",
     "html": "<h2>My favourite things</h2>\n", "css": "", "js": "",
     "checks": [{"type": "count", "selector": "ul li", "min": 3, "msg": "Put at least 3 <li> items inside a <ul>."},
                {"type": "attr", "selector": "a", "attr": "href", "msg": "Add an <a> link with an href."}],
     "hints": ["<ul><li>Mangoes</li><li>Chess</li><li>Music</li></ul>", "<a href=\"https://www.kenya.go.ke\">Visit</a>"],
     "solution": {"html": "<ul><li>A</li><li>B</li><li>C</li></ul><a href=\"https://example.com\">x</a>", "css": "", "js": ""}},
    {"kind": "web", "title": "A button that talks", "unit": "Interactive pages",
     "intro": "JavaScript makes pages react. Find an element, then run code when it's clicked:\n`document.querySelector('#hello').onclick = () => { ... }`",
     "task": "When the button with id hello is clicked, the paragraph with id msg should say Hello, StadiSpace!",
     "html": "<button id=\"hello\">Say hello</button>\n<p id=\"msg\"></p>\n", "css": "", "js": "// Your code here\n",
     "checks": [{"type": "exists", "selector": "#hello", "msg": "Keep the button with id hello."},
                {"type": "click", "selector": "#hello"},
                {"type": "text", "selector": "#msg", "contains": "Hello, StadiSpace!", "msg": "Clicking the button should put Hello, StadiSpace! in #msg."}],
     "hints": ["const msg = document.querySelector('#msg');", "msg.textContent = 'Hello, StadiSpace!';"],
     "solution": {"html": "<button id=\"hello\">Hi</button><p id=\"msg\"></p>", "css": "",
                  "js": "document.querySelector('#hello').onclick = () => { document.querySelector('#msg').textContent = 'Hello, StadiSpace!'; };"}},
    {"kind": "web", "title": "Build a calculator", "unit": "Interactive pages",
     "intro": "Read what's typed in an <input> with `.value`. It's text, so turn it into a number with `Number(...)`.",
     "task": "Make two inputs (#a and #b), a button #add, and show the sum in #result when it's clicked.",
     "html": "<input id=\"a\" type=\"number\">\n<input id=\"b\" type=\"number\">\n<button id=\"add\">Add</button>\n<p id=\"result\"></p>\n",
     "css": "", "js": "",
     "checks": [{"type": "fill", "selector": "#a", "value": "7"}, {"type": "fill", "selector": "#b", "value": "5"},
                {"type": "click", "selector": "#add"},
                {"type": "text", "selector": "#result", "contains": "12", "msg": "7 + 5 should show 12 in #result (not 75!)."}],
     "hints": ["Number(document.querySelector('#a').value)", "Set document.querySelector('#result').textContent = a + b"],
     "solution": {"html": "<input id=\"a\"><input id=\"b\"><button id=\"add\">+</button><p id=\"result\"></p>", "css": "",
                  "js": "document.querySelector('#add').onclick=()=>{const a=Number(document.querySelector('#a').value),b=Number(document.querySelector('#b').value);document.querySelector('#result').textContent=a+b;};"}},
    {"kind": "python", "title": "Quiz app", "unit": "Python apps",
     "intro": "Store questions and answers in a list of pairs, loop through them, and keep score.",
     "example": 'qs = [("Capital of Kenya?", "Nairobi")]\nfor q, a in qs:\n    print(q)',
     "task": "Ask the three questions in the list (print each one, then read an answer). Ignore capitals when checking. At the end print: You scored X/3",
     "starter": 'questions = [\n    ("Capital of Kenya?", "Nairobi"),\n    ("5 x 6?", "30"),\n    ("Largest lake in Africa?", "Victoria"),\n]\n',
     "tests": [{"type": "contains", "input": "nairobi\n30\nVictoria", "expect": "You scored 3/3"},
               {"type": "contains", "input": "Mombasa\n30\nTana", "expect": "You scored 1/3"},
               {"type": "contains", "input": "a\nb\nc", "expect": "Capital of Kenya?"}],
     "hints": ["score = 0 before the loop.", "if input().strip().lower() == a.lower(): score += 1"],
     "solution": 'questions = [("Capital of Kenya?", "Nairobi"), ("5 x 6?", "30"), ("Largest lake in Africa?", "Victoria")]\nscore = 0\nfor q, a in questions:\n    print(q)\n    if input().strip().lower() == a.lower():\n        score += 1\nprint(f"You scored {score}/3")'},
    {"kind": "python", "title": "Text adventure", "unit": "Python apps",
     "intro": "Games are decisions. Read the player's choice and send the story down different paths.",
     "example": 'choice = input()\nif choice == "left":\n    print("A lion!")',
     "task": "Print You reach a fork in the road. then read left or right. left -> print You find treasure! ; right -> print A river blocks the way. ; anything else -> print You stand still.",
     "starter": "", "tests": [{"type": "contains", "input": "left", "expect": "You find treasure!"},
                              {"type": "contains", "input": "right", "expect": "A river blocks the way."},
                              {"type": "contains", "input": "jump", "expect": "You stand still."},
                              {"type": "contains", "input": "left", "expect": "You reach a fork in the road."}],
     "hints": ["Use if / elif / else on the choice."],
     "solution": 'print("You reach a fork in the road.")\nc = input().strip().lower()\nif c == "left":\n    print("You find treasure!")\nelif c == "right":\n    print("A river blocks the way.")\nelse:\n    print("You stand still.")'},
    {"kind": "web", "title": "Your portfolio", "unit": "Final project",
     "intro": "Real sites have structure: <header>, <nav> with links, <section>s of content and a <footer>. Make it yours - this is the page you'll show people.",
     "task": "Build a portfolio: a <header> with your name in an <h1>, a <nav> with at least 3 links, at least 2 <section>s, a <footer>, and some CSS.",
     "html": "<header>\n  <h1></h1>\n</header>\n", "css": "", "js": "",
     "checks": [{"type": "text", "selector": "header h1", "nonempty": True, "msg": "Put your name in an <h1> inside <header>."},
                {"type": "count", "selector": "nav a", "min": 3, "msg": "Add a <nav> with at least 3 <a> links."},
                {"type": "count", "selector": "section", "min": 2, "msg": "Add at least 2 <section>s."},
                {"type": "exists", "selector": "footer", "msg": "Finish with a <footer>."},
                {"type": "style", "selector": "body", "prop": "font-family", "not": "\"Times New Roman\"", "msg": "Style it: set a font-family on body."}],
     "hints": ["<nav><a href=\"#about\">About</a> <a href=\"#skills\">Skills</a> <a href=\"#contact\">Contact</a></nav>"],
     "solution": {"html": "<header><h1>Me</h1></header><nav><a href='#a'>A</a><a href='#b'>B</a><a href='#c'>C</a></nav><section>1</section><section>2</section><footer>f</footer>",
                  "css": "body{font-family:sans-serif}", "js": ""}},
]

# ── Curriculum v2: quizzes, puzzles, fix-the-bug lessons, new units and capstones ──
from .content_more import BUILD_EXTRA, BUILD_ORDER, BUILD_UNITS, PY_EXTRA, PY_TAIL  # noqa: E402


def _weave(base, extra):
    after = dict(extra)
    woven = []
    for item in base:
        woven.append(item)
        woven.extend(after.get(item["title"], []))
    return woven


PYTHON = _weave(PYTHON, PY_EXTRA) + PY_TAIL
_BY_TITLE = {b["title"]: b for b in BUILD + BUILD_EXTRA}
BUILD = [{**_BY_TITLE[t], "unit": BUILD_UNITS.get(t, _BY_TITLE[t]["unit"])} for t in BUILD_ORDER]

TRACKS = [
    {"key": "quest", "title": "Code Quest", "emoji": "🤖", "color": "#F97316", "grade_min": 4, "grade_max": 6, "order": 1,
     "tagline": "Guide Bolt the robot with code blocks.",
     "description": "Drag-free code blocks: sequences, loops and smart decisions, one maze at a time."},
    {"key": "python", "title": "Python", "emoji": "🐍", "color": "#2563EB", "grade_min": 7, "grade_max": 9, "order": 2,
     "tagline": "Real Python, right in your browser.",
     "description": "The language used at Google and NASA. Variables, decisions, loops, lists, functions, text, dictionaries and errors - with four capstone projects, ending with fixing someone else's buggy code."},
    {"key": "build", "title": "Build It", "emoji": "🚀", "color": "#7C3AED", "grade_min": 10, "grade_max": 12, "order": 3,
     "tagline": "Ship real projects. Earn a certificate.",
     "description": "HTML, CSS, JavaScript and Python apps. Four capstones: a shop for a real client, a homework planner, fixing a broken site, and your own portfolio."},
]


XP = {"maze": 20, "quiz": 15, "parsons": 20, "python": 30, "web": 30, "project": 100}


def xp_for(kind):
    return XP.get(kind, 30)


def lessons_for(key):
    if key == "quest":
        return [dict(kind="maze", title=m["title"], unit=m["unit"],
                     payload={k: m[k] for k in ("story", "grid", "dir", "blocks", "par", "solution")}) for m in MAZES]
    items = PYTHON if key == "python" else BUILD
    return [dict(kind=p.get("kind", "python"), title=p["title"], unit=p["unit"],
                 payload={k: v for k, v in p.items() if k not in ("title", "unit", "kind")}) for p in items]


def seed(Track, Lesson):
    """Create the starter tracks and lessons if there are none."""
    if Track.objects.exists():
        return
    for t in TRACKS:
        track = Track.objects.create(**t)
        for i, l in enumerate(lessons_for(t["key"]), start=1):
            Lesson.objects.create(track=track, order=i, xp=xp_for(l["kind"]), **l)


# Lessons renamed since they were first loaded: old title -> new title, so the
# rename keeps the lesson (and everyone's progress on it).
RENAMED = {
    "Capstone: Fix the AI's code": "Capstone: Fix the buggy code",
    "Capstone: Fix the AI's quiz site": "Capstone: Fix the broken quiz site",
}


def sync(Track, Lesson):
    """Bring an existing database up to this curriculum. Lessons are matched by
    title, so ids - and everyone's progress - are kept; new ones are added in
    place; lessons an admin added that aren't in the curriculum move to the end."""
    for old, new in RENAMED.items():
        if not Lesson.objects.filter(title=new).exists():
            Lesson.objects.filter(title=old).update(title=new)
    for t in TRACKS:
        track, _ = Track.objects.get_or_create(key=t["key"], defaults=t)
        Track.objects.filter(pk=track.pk).update(description=t["description"])
        wanted = lessons_for(t["key"])
        existing = {l.title: l for l in Lesson.objects.filter(track=track)}
        for i, l in enumerate(wanted, start=1):
            row = existing.pop(l["title"], None)
            if row:
                row.kind, row.unit, row.payload, row.order, row.xp = l["kind"], l["unit"], l["payload"], i, xp_for(l["kind"])
                row.save(update_fields=["kind", "unit", "payload", "order", "xp"])
            else:
                Lesson.objects.create(track=track, order=i, xp=xp_for(l["kind"]), is_active=True, **l)
        for j, row in enumerate(sorted(existing.values(), key=lambda x: x.order), start=len(wanted) + 1):
            Lesson.objects.filter(pk=row.pk).update(order=j)
