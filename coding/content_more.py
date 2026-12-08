"""Curriculum v2: checkpoint quizzes, put-it-in-order puzzles, fix-the-bug
lessons, new units (text, dictionaries, errors, styling) and multi-step
capstone projects - including "Fix the buggy code", where students test, fix,
explain and extend code someone else wrote in a hurry.

content.py weaves these into the original lessons. Every code step carries a
reference solution; coding/tests.py proves each one passes and that each step
needs new work (the previous step's code fails it).

Shapes
  quiz     {intro, questions: [{q, code?, options: [...], answer: index, explain}]}, need = how many to pass
  parsons  {intro, task, lines: [correct order], distractors: [...], also: [[other correct orders]]}
  project  {lang: python|web, brief, starter, stretch, ai?, steps: [
              {type: "code", title, task, tests|checks, hints, solution} | {type: "quiz", title, task, questions}]}
"""


def out(expect, inp=""):
    return {"type": "output", "input": inp, "expect": expect}


def has(expect, inp=""):
    return {"type": "contains", "input": inp, "expect": expect}


def check(code, msg):
    return {"type": "assert", "code": code, "msg": msg}


def Q(q, options, answer, explain="", code=""):
    return {"q": q, "code": code, "options": options, "answer": answer, "explain": explain}


def quiz(title, unit, questions, intro="Read each piece of code carefully and work out what it does before you pick."):
    return {"kind": "quiz", "title": title, "unit": unit, "intro": intro, "questions": questions}


def parsons(title, unit, task, lines, distractors=(), also=(), hints=(),
            intro="Code runs from top to bottom, so order matters. Tap the pieces to build the program, then check it."):
    return {"kind": "parsons", "title": title, "unit": unit, "intro": intro, "task": task, "lines": list(lines),
            "distractors": list(distractors), "also": [list(a) for a in also], "hints": list(hints)}


def debug(**kw):
    return {"kind": "python", "debug": True, **kw}


def step(title, task, **kw):
    return {"type": "code", "title": title, "task": task, **kw}


def qstep(title, questions, task="Answer these about your own code."):
    return {"type": "quiz", "title": title, "task": task, "questions": questions}


def project(title, lang, brief, steps, starter, stretch, ai=False):
    return {"kind": "project", "title": title, "unit": "Capstone", "lang": lang, "brief": brief, "steps": steps,
            "starter": starter, "stretch": stretch, "ai": ai}


# ───────────────────────────── Python: capstone code ─────────────────────────────
FARE_1 = 'km = int(input())\nprint(f"Distance: {km} km")'
FARE_2 = FARE_1 + '\nfare = 50\nif km > 5:\n    fare = fare + (km - 5) * 10\nprint(f"Fare: KES {fare}")'
FARE_3 = (FARE_1 + '\nfare = 50\nif km > 5:\n    fare = fare + (km - 5) * 10\nrush = input().strip().lower()\n'
          'if rush == "yes":\n    fare = fare + 30\nprint(f"Fare: KES {fare}")')
FARE_5 = (FARE_1 + '\nfare = 50\nif km > 5:\n    fare = fare + (km - 5) * 10\nrush = input().strip().lower()\n'
          'if rush == "yes":\n    fare = fare + 30\nwho = input().strip().lower()\nif who == "student":\n    fare = fare // 2\n'
          'print(f"Fare: KES {fare}")')

CLASS = "5\n70\n55\n90\n38\n61"
CLASS2 = "3\n50\n60\n71"
REPORT_1 = 'n = int(input())\nmarks = []\nfor _ in range(n):\n    marks.append(int(input()))\nprint(f"Students: {n}")'
REPORT_2 = REPORT_1 + ('\nprint(f"Highest: {max(marks)}")\nprint(f"Lowest: {min(marks)}")\n'
                       'print(f"Average: {round(sum(marks) / len(marks), 1)}")')
REPORT_3 = REPORT_2 + '\npassed = 0\nfor m in marks:\n    if m >= 50:\n        passed += 1\nprint(f"Passed: {passed}")'
REPORT_5 = REPORT_3 + ('\na = b = c = d = 0\nfor m in marks:\n    if m >= 80:\n        a += 1\n    elif m >= 60:\n        b += 1\n'
                       '    elif m >= 40:\n        c += 1\n    else:\n        d += 1\nprint(f"A: {a} B: {b} C: {c} D: {d}")')
R2 = "Students: 5\nHighest: 90\nLowest: 38\nAverage: 62.8"
R2b = "Students: 3\nHighest: 71\nLowest: 50\nAverage: 60.3"

MONEY = "in 500\nout 120\nout 80\ndone"
MONEY_1 = ('count = 0\nwhile True:\n    line = input().strip()\n    if line == "done":\n        break\n    count += 1\n'
           'print(f"Entries: {count}")')
MONEY_2 = ('balance = 0\ncount = 0\nwhile True:\n    line = input().strip()\n    if line == "done":\n        break\n'
           '    kind, amount = line.split()\n    amount = int(amount)\n    if kind == "in":\n        balance += amount\n'
           '    else:\n        balance -= amount\n    count += 1\nprint(f"Entries: {count}")\nprint(f"Balance: KES {balance}")')
MONEY_3 = ('balance = 0\ncount = 0\nwhile True:\n    line = input().strip()\n    if line == "done":\n        break\n'
           '    kind, amount = line.split()\n    amount = int(amount)\n    if kind == "out" and amount > balance:\n'
           '        print(f"Declined: {amount}")\n        continue\n    if kind == "in":\n        balance += amount\n'
           '    else:\n        balance -= amount\n    count += 1\nprint(f"Entries: {count}")\nprint(f"Balance: KES {balance}")')
MONEY_5 = ('balance = 0\ncount = 0\nwhile True:\n    line = input().strip()\n    if line == "done":\n        break\n'
           '    parts = line.split()\n    try:\n        kind = parts[0]\n        amount = int(parts[1])\n'
           '        if len(parts) != 2 or kind not in ("in", "out"):\n            raise ValueError\n'
           '    except (ValueError, IndexError):\n        print(f"Skipped: {line}")\n        continue\n'
           '    if kind == "out" and amount > balance:\n        print(f"Declined: {amount}")\n        continue\n'
           '    if kind == "in":\n        balance += amount\n    else:\n        balance -= amount\n    count += 1\n'
           'print(f"Entries: {count}")\nprint(f"Balance: KES {balance}")')

LIBRARY_AI = '''# Library helper - written in a hurry by a classmate
books = {"Kifo Kisimani": 3, "Blossoms of the Savannah": 2, "A Doll's House": 0}


def borrow(title):
    if title in books:
        books[title] = books[title] - 1
        return "Borrowed " + title
    return "We don't have " + title


def available():
    names = []
    for title in books:
        if books[title] >= 0:
            names.append(title)
    return names
'''
LIBRARY_2 = LIBRARY_AI.replace("if books[title] >= 0:", "if books[title] > 0:")
LIBRARY_3 = LIBRARY_2.replace(
    '    if title in books:\n        books[title] = books[title] - 1',
    '    if title in books:\n        if books[title] == 0:\n            return "Sorry, " + title + " is out"\n'
    '        books[title] = books[title] - 1')
LIBRARY_5 = LIBRARY_3 + '''

def give_back(title):
    books[title] = books.get(title, 0) + 1
    return "Thanks for returning " + title
'''

# ───────────────────────────── Python: new lessons ─────────────────────────────
# (title of the lesson they follow, [new lessons])
PY_EXTRA = [
    ("Python the calculator", [
        quiz("What will it print?", "Say hello", [
            Q("What does this print?", ["7", "3 + 4", "Error", "34"], 1, "Inside quotes it's text, so Python prints it exactly as written.", 'print("3 + 4")'),
            Q("And this one?", ["7", "3 + 4", "34", "Error"], 0, "No quotes - so Python does the maths first.", "print(3 + 4)"),
            Q("What does this print?", ["2", "2.5", "2.4", "Error"], 1, "/ always gives a decimal answer in Python.", "print(10 / 4)"),
            Q("How many lines appear?", ["1", "2", "3", "0"], 1, "Every print() starts a new line.", 'print("Habari")\nprint("yako")'),
        ]),
        debug(title="Fix the bug: the missing quote", unit="Say hello",
              intro="A bug is a mistake in code. Every coder fixes bugs every single day. Run the code, read the error message, then fix it.",
              task="This program should print Karibu Kenya! but it crashes. Find the bug and fix it.",
              starter='print("Karibu Kenya!)\n', tests=[out("Karibu Kenya!")],
              hints=["Every opening quote needs a closing quote."], solution='print("Karibu Kenya!")'),
    ]),
    ("Duka till", [
        parsons("Order it: the change", "Variables",
                "A customer buys 3 items of the same price and pays with KES 1000. Build the program that prints their change.",
                ["price = int(input())", "total = price * 3", "change = 1000 - total", 'print(f"Change: KES {change}")'],
                distractors=["change = total - 1000"], hints=["You can't work out the change before you know the total."]),
        quiz("Variables checkpoint", "Variables", [
            Q("What does this print?", ["5", "7", "x + 2", "52"], 1, "x starts at 5, then becomes 5 + 2.", "x = 5\nx = x + 2\nprint(x)"),
            Q("What does this print?", ["7", "52", "Error", "5 2"], 1, "They're text (in quotes), so + joins them together.", 'a = "5"\nb = "2"\nprint(a + b)'),
            Q("The user types 14. What happens?", ["15", "141", "Error", "14"], 2,
              "input() gives text, and you can't add a number to text. Use int(input()).", "age = input()\nprint(age + 1)"),
            Q("Which is a good variable name?", ["2nd_score", "total marks", "total_marks", "print"], 2,
              "Names can't start with a digit or have spaces, and print is already taken by Python."),
        ]),
    ]),
    ("Even or odd?", [
        debug(title="Fix the bug: the gate", unit="Decisions",
              intro="Some bugs don't crash - the program runs but gives the wrong answer. The fix is to test the edges: the numbers right at the boundary.",
              task="Entry to the park is free for children under 5. Everyone else pays KES 100. This program gives the wrong answer for one age - find it and fix it.",
              starter='age = int(input())\nif age > 5:\n    print("KES 100")\nelse:\n    print("Free")\n',
              tests=[out("Free", "3"), out("KES 100", "5"), out("KES 100", "12"), out("Free", "4")],
              hints=["Try age 5 in your head. Is a 5-year-old 'under 5'?", "> and >= are different."],
              solution='age = int(input())\nif age >= 5:\n    print("KES 100")\nelse:\n    print("Free")'),
        quiz("Decisions checkpoint", "Decisions", [
            Q("What does this print?", ["Pass", "Fail", "Nothing", "Error"], 1, "50 is not greater than 50, so the else runs.",
              'marks = 50\nif marks > 50:\n    print("Pass")\nelse:\n    print("Fail")'),
            Q("What does this print?", ["A", "B", "A then B", "C"], 0, "Python stops at the first condition that's true.",
              'x = 7\nif x > 5:\n    print("A")\nelif x > 3:\n    print("B")\nelse:\n    print("C")'),
            Q("What does == do?", ["Puts a value in a variable", "Checks if two things are equal", "Adds two numbers", "Ends the program"], 1,
              "= stores a value; == compares."),
            Q("What does this print?", ["3", "2", "3.5", "0"], 1, "14 divided by 4 is 3 remainder 2.", "print(14 % 4)"),
        ]),
        project("Capstone: Matatu fare app", "python",
                "Matatu fares depend on distance, the time of day and who's travelling. You'll build the fare app a SACCO could use - "
                "one feature at a time, all in the same program.",
                [step("Ask the distance", "Read the distance in km (a whole number) and print it like: Distance: 12 km",
                      tests=[out("Distance: 12 km", "12"), out("Distance: 3 km", "3")],
                      hints=["km = int(input())", 'print(f"Distance: {km} km")'], solution=FARE_1),
                 step("Work out the fare", "The fare is KES 50 for the first 5 km, plus KES 10 for every km after that. "
                      "After the distance line, print: Fare: KES 120 (that's for 12 km).",
                      tests=[out("Distance: 12 km\nFare: KES 120", "12"), out("Distance: 3 km\nFare: KES 50", "3"),
                             out("Distance: 5 km\nFare: KES 50", "5")],
                      hints=["Start with fare = 50.", "Only add more if km > 5: (km - 5) * 10"], solution=FARE_2),
                 step("Rush hour", "Now read a second line: yes or no - is it rush hour? In rush hour the fare goes up by KES 30. "
                      "Accept YES or Yes too. Print the Fare: line once, at the end.",
                      tests=[out("Distance: 12 km\nFare: KES 150", "12\nyes"), out("Distance: 12 km\nFare: KES 120", "12\nno"),
                             out("Distance: 4 km\nFare: KES 80", "4\nYES")],
                      hints=["rush = input().strip().lower()", "Move the Fare print to the very end."], solution=FARE_3),
                 qstep("Explain your app", [
                     Q("For a 9 km trip outside rush hour, what does your app print?", ["Fare: KES 90", "Fare: KES 80", "Fare: KES 50", "Fare: KES 120"], 0,
                       "50 for the first 5 km, plus 4 more km x 10."),
                     Q("Why do we use .lower() on the rush hour answer?", ["To make it shorter", "So YES, Yes and yes all count",
                                                                         "To turn it into a number", "Python needs it after input()"], 1,
                       "Users type in all sorts of ways. .lower() makes them all the same."),
                 ]),
                 step("Student discount", "Finally, read a third line: student or adult. Students pay half - use // 2 so the fare stays a whole number. "
                      "Print the Fare: line last.",
                      tests=[out("Distance: 12 km\nFare: KES 75", "12\nyes\nstudent"), out("Distance: 12 km\nFare: KES 150", "12\nyes\nadult"),
                             out("Distance: 3 km\nFare: KES 25", "3\nno\nStudent")],
                      hints=["Read who = input().strip().lower() after the rush hour question.", "fare = fare // 2"], solution=FARE_5)],
                starter="# Matatu fare app\n",
                stretch="Add a night fare: if a fourth line says night, add KES 50 - and print a full receipt with each part of the fare."),
    ]),
    ("Add them all up", [
        parsons("Order it: running total", "Loops", "Build a program that reads n and prints the total of 1 + 2 + ... + n.",
                ["n = int(input())", "total = 0", "for i in range(1, n + 1):", "    total = total + i", "print(total)"],
                distractors=["    total = i", "    print(total)"],
                also=[["total = 0", "n = int(input())", "for i in range(1, n + 1):", "    total = total + i", "print(total)"]],
                hints=["The total must start at 0 before the loop.", "print(total) has no indent - it runs once, after the loop."]),
        debug(title="Fix the bug: the silent countdown", unit="Loops",
              intro="`range(start, stop, step)` can count backwards with a step of -1: `range(3, 0, -1)` gives 3, 2, 1.",
              task="This should count down 5, 4, 3, 2, 1 and then print Go! - but the numbers never appear. Fix it.",
              starter='for i in range(5, 0):\n    print(i)\nprint("Go!")\n', tests=[out("5\n4\n3\n2\n1\nGo!")],
              hints=["range(5, 0) counts UP from 5 to 0 - there's nothing there!", "Add a third number: the step."],
              solution='for i in range(5, 0, -1):\n    print(i)\nprint("Go!")'),
        quiz("Loops checkpoint", "Loops", [
            Q("What does this print?", ["1 2 3 (one per line)", "0 1 2 (one per line)", "0 1 2 3 (one per line)", "3"], 1,
              "range(3) starts at 0 and stops before 3.", "for i in range(3):\n    print(i)"),
            Q("What does this print?", ["6", "12", "246", "0"], 1, "2 + 4 + 6 = 12.", "total = 0\nfor x in [2, 4, 6]:\n    total = total + x\nprint(total)"),
            Q("What does this print?", ["16", "20", "32", "64"], 2, "1, 2, 4, 8, 16, 32 - the loop stops once n is no longer below 20.",
              "n = 1\nwhile n < 20:\n    n = n * 2\nprint(n)"),
            Q("How many times is Hi printed?", ["8", "6", "7", "2"], 1, "range(2, 8) is 2, 3, 4, 5, 6, 7 - six numbers.", 'for i in range(2, 8):\n    print("Hi")'),
        ]),
    ]),
    ("Top scorers", [
        {"title": "Pick from a list", "unit": "Lists",
         "intro": "Each item in a list has a position called an index. Counting starts at 0! `names[0]` is the first item and `names[-1]` is the last.",
         "example": 'days = ["Mon", "Tue", "Wed"]\nprint(days[0])\nprint(days[-1])',
         "task": "Print the first county, then the last county, then how many counties are in the list - each on its own line.",
         "starter": 'counties = ["Mombasa", "Kisumu", "Nakuru", "Nyeri", "Turkana"]\n',
         "tests": [out("Mombasa\nTurkana\n5"), {"type": "code_has", "pattern": r"counties\[", "msg": "Use indexes like counties[0]."}],
         "hints": ["counties[0] and counties[-1]", "len(counties)"],
         "solution": 'counties = ["Mombasa", "Kisumu", "Nakuru", "Nyeri", "Turkana"]\nprint(counties[0])\nprint(counties[-1])\nprint(len(counties))'},
        quiz("Lists checkpoint", "Lists", [
            Q("What does this print?", ["4", "8", "15", "Error"], 1, "Index 1 is the second item - counting starts at 0.", "nums = [4, 8, 15]\nprint(nums[1])"),
            Q("What does this print?", ["1", "2", "pawpaw", "Error"], 1, ".append() added a second item.", 'fruits = ["mango"]\nfruits.append("pawpaw")\nprint(len(fruits))'),
            Q("What does this print?", ["[3, 1, 2]", "[1, 2, 3]", "[3, 2, 1]", "6"], 1, "sorted() gives a new list from smallest to biggest.", "x = [3, 1, 2]\nprint(sorted(x))"),
            Q("What happens?", ["Bea", "Ali", "IndexError", "None"], 2, "Only positions 0 and 1 exist.", 'names = ["Ali", "Bea"]\nprint(names[2])'),
        ]),
        project("Capstone: Class report card", "python",
                "Teachers spend hours on mark sheets. Build a program that reads a whole class's marks and writes the summary for them.",
                [step("Read the marks", "The first line says how many students there are. Read that many marks (one per line) into a list, then print: Students: 5",
                      tests=[out("Students: 5", CLASS), out("Students: 3", CLASS2),
                             {"type": "code_has", "pattern": r"\.append\(", "msg": "Store the marks in a list with .append()."}],
                      hints=["marks = [] before the loop.", "marks.append(int(input()))"], solution=REPORT_1),
                 step("Top, bottom, average", "After Students:, print Highest:, Lowest: and Average: (rounded to 1 decimal place), each on its own line.",
                      tests=[out(R2, CLASS), out(R2b, CLASS2)],
                      hints=["max(marks), min(marks)", "round(sum(marks) / len(marks), 1)"], solution=REPORT_2),
                 step("Who passed?", "A pass is 50 or more. Add a line: Passed: 4 (how many students passed).",
                      tests=[out(R2 + "\nPassed: 4", CLASS), out(R2b + "\nPassed: 3", CLASS2)],
                      hints=["Count with a loop: passed = 0, then passed += 1 for each mark >= 50."], solution=REPORT_3),
                 qstep("Explain your report", [
                     Q("If the student who got 38 had got 0 instead, which lines change?", ["Lowest and Average", "Lowest, Average and Passed",
                                                                                               "Only Lowest", "Highest and Lowest"], 0,
                       "38 was already a fail, so Passed stays the same."),
                     Q("Why store the marks in a list instead of separate variables?", ["Lists are faster to type", "We don't know how many students there will be",
                                                                                         "Python can't add variables", "Lists use less memory"], 1,
                       "A list grows to fit any class size."),
                 ]),
                 step("Grade bands", "Finish with one line counting grades: A: 1 B: 2 C: 1 D: 1 - where A is 80+, B is 60-79, C is 40-59 and D is below 40.",
                      tests=[out(R2 + "\nPassed: 4\nA: 1 B: 2 C: 1 D: 1", CLASS), out(R2b + "\nPassed: 3\nA: 0 B: 2 C: 1 D: 0", CLASS2)],
                      hints=["Four counters: a = b = c = d = 0", "if / elif / elif / else inside one loop."], solution=REPORT_5)],
                starter="# Class report card\n",
                stretch="Read each student's name too, and print the name of the top student next to the highest mark."),
    ]),
    ("Guess the number", [
        debug(title="Fix the bug: forgot to return", unit="Functions",
              intro="Printing a value is not the same as returning it. A returned value can be saved, compared and used again; a printed one is just shown.",
              task="vat(price) should RETURN the price plus 16% VAT. The checks use the returned value - but right now the function gives back nothing (None). Fix it.",
              starter="def vat(price):\n    total = price * 1.16\n    print(total)\n",
              tests=[check("assert round(vat(100), 2) == 116.0", "vat(100) should return 116.0"),
                     check("assert round(vat(250), 2) == 290.0", "vat(250) should return 290.0")],
              hints=["Swap print for return."], solution="def vat(price):\n    total = price * 1.16\n    return total"),
        quiz("Functions checkpoint", "Functions", [
            Q("What does this print?", ["5", "10", "23", "Error"], 1, "add(2, 3) returns 5, then x 2.", "def add(a, b):\n    return a + b\n\nprint(add(2, 3) * 2)"),
            Q("What does this print?", ["goal!", "GOAL!", "GOAL", "Error"], 1, ".upper() makes capitals, then ! is joined on.",
              'def shout(w):\n    return w.upper() + "!"\n\nprint(shout("goal"))'),
            Q("What's the difference between print and return inside a function?",
              ["None - they're the same", "return hands the value back to the code that called it; print only shows it",
               "print is faster", "return shows it on the screen"], 1),
            Q("What does this print?", ["pos", "not pos", "0", "Nothing"], 1, "0 is not greater than 0.",
              'def f(x):\n    if x > 0:\n        return "pos"\n    return "not pos"\n\nprint(f(0))'),
        ]),
    ]),
]

# New units after Functions.
PY_TAIL = [
    {"title": "Count the vowels", "unit": "Text",
     "intro": "You can loop over text one letter at a time, just like a list. `in` checks if something is inside something else: `\"a\" in \"aeiou\"` is True.",
     "example": 'for letter in "Jambo":\n    print(letter)',
     "task": "Write count_vowels(word) that returns how many vowels (a, e, i, o, u) are in the word. Capital letters count too.",
     "starter": "def count_vowels(word):\n    \n",
     "tests": [check("assert count_vowels('banana') == 3", "count_vowels('banana') should be 3"),
               check("assert count_vowels('Eldoret') == 3", "count_vowels('Eldoret') should be 3 - capital E counts"),
               check("assert count_vowels('rhythm') == 0", "count_vowels('rhythm') should be 0")],
     "hints": ["Loop over word.lower()", "if ch in 'aeiou': add 1"],
     "solution": "def count_vowels(word):\n    n = 0\n    for ch in word.lower():\n        if ch in 'aeiou':\n            n += 1\n    return n"},
    {"title": "Initials maker", "unit": "Text",
     "intro": "`.split()` breaks text into a list of words. `word[0]` is the first letter of a word. Add text together with +.",
     "example": 'words = "Harambee Stars".split()\nprint(words)\nprint(words[1][0])',
     "task": "Read a full name and print the initials as capitals with dots - for wanjiru mumbi achieng print W.M.A.",
     "starter": "name = input()\n", "tests": [out("W.M.A.", "wanjiru mumbi achieng"), out("D.O.", "David Ochieng")],
     "hints": ["for w in name.split():", 'Build it up: result += w[0].upper() + "."'],
     "solution": 'name = input()\nresult = ""\nfor w in name.split():\n    result += w[0].upper() + "."\nprint(result)'},
    {"title": "Secret code", "unit": "Text",
     "intro": "Every letter has a number: `ord(\"a\")` is 97 and `chr(98)` is \"b\". Shift the numbers and you have a secret code - Julius Caesar used one over 2,000 years ago.",
     "example": 'print(ord("a"))\nprint(chr(97 + 2))',
     "task": "Write encode(word, shift) for lowercase words: move each letter shift places along the alphabet, wrapping z back round to a. "
             "encode('abc', 1) is 'bcd' and encode('xyz', 3) is 'abc'.",
     "starter": "def encode(word, shift):\n    \n",
     "tests": [check("assert encode('abc', 1) == 'bcd'", "encode('abc', 1) should be 'bcd'"),
               check("assert encode('xyz', 3) == 'abc'", "encode('xyz', 3) should wrap round to 'abc'"),
               check("assert encode('jambo', 2) == 'lcodq'", "encode('jambo', 2) should be 'lcodq'")],
     "hints": ["(ord(ch) - 97 + shift) % 26 gives the new position, 0 to 25.", "chr(position + 97) turns it back into a letter."],
     "solution": "def encode(word, shift):\n    result = ''\n    for ch in word:\n        result += chr((ord(ch) - 97 + shift) % 26 + 97)\n    return result"},
    parsons("Order it: password checker", "Text",
            "Build check(pw): it returns 'Strong' if the password has at least 8 characters AND contains a digit, otherwise 'Weak'.",
            ["def check(pw):", "    has_digit = False", "    for ch in pw:", "        if ch.isdigit():", "            has_digit = True",
             "    if len(pw) >= 8 and has_digit:", "        return 'Strong'", "    return 'Weak'"],
            distractors=["    if len(pw) > 8 or has_digit:"],
            hints=["has_digit must be set to False before the loop starts looking.", "The indents show which lines belong inside which."]),
    {"title": "Look it up", "unit": "Dictionaries",
     "intro": "A dictionary stores pairs: a key and its value. `capitals[\"Kenya\"]` looks up the value for the key \"Kenya\". `\"Kenya\" in capitals` checks if a key exists.",
     "example": 'capitals = {"Kenya": "Nairobi", "Uganda": "Kampala"}\nprint(capitals["Uganda"])',
     "task": "Read a country and print its capital from the dictionary. If it isn't there, print I don't know that one",
     "starter": 'capitals = {"Kenya": "Nairobi", "Uganda": "Kampala", "Tanzania": "Dodoma", "Rwanda": "Kigali"}\n',
     "tests": [out("Nairobi", "Kenya"), out("Kigali", "Rwanda"), out("I don't know that one", "Ghana")],
     "hints": ["if country in capitals:"],
     "solution": 'capitals = {"Kenya": "Nairobi", "Uganda": "Kampala", "Tanzania": "Dodoma", "Rwanda": "Kigali"}\ncountry = input()\n'
                 'if country in capitals:\n    print(capitals[country])\nelse:\n    print("I don\'t know that one")'},
    {"title": "Word counter", "unit": "Dictionaries",
     "intro": "Dictionaries are perfect for counting. `.get(key, 0)` gives 0 when the key isn't there yet, so you can always add 1.",
     "example": 'count = {}\nfor fruit in ["mango", "kiwi", "mango"]:\n    count[fruit] = count.get(fruit, 0) + 1\nprint(count)',
     "task": "Write count_words(text) that returns a dictionary of how many times each word appears. Ignore capitals.",
     "starter": "def count_words(text):\n    \n",
     "tests": [check("assert count_words('the cat the dog') == {'the': 2, 'cat': 1, 'dog': 1}", "count_words('the cat the dog') should give {'the': 2, 'cat': 1, 'dog': 1}"),
               check("assert count_words('Go go GO') == {'go': 3}", "count_words('Go go GO') should give {'go': 3}")],
     "hints": ["Loop over text.lower().split()", "counts[w] = counts.get(w, 0) + 1"],
     "solution": "def count_words(text):\n    counts = {}\n    for w in text.lower().split():\n        counts[w] = counts.get(w, 0) + 1\n    return counts"},
    {"title": "Phone book", "unit": "Dictionaries",
     "intro": "`sorted(book)` gives the keys of a dictionary in A-Z order. Look each one up to get its value.",
     "example": 'ages = {"Zawadi": 13, "Baraka": 12}\nfor name in sorted(ages):\n    print(name, ages[name])',
     "task": "Print every contact in A-Z order like: Akinyi: 0712 000 111",
     "starter": 'book = {"Otieno": "0733 222 333", "Akinyi": "0712 000 111", "Wekesa": "0790 555 444"}\n',
     "tests": [out("Akinyi: 0712 000 111\nOtieno: 0733 222 333\nWekesa: 0790 555 444")],
     "hints": ["for name in sorted(book):", 'print(f"{name}: {book[name]}")'],
     "solution": 'book = {"Otieno": "0733 222 333", "Akinyi": "0712 000 111", "Wekesa": "0790 555 444"}\nfor name in sorted(book):\n    print(f"{name}: {book[name]}")'},
    quiz("Dictionaries checkpoint", "Dictionaries", [
        Q("What does this print?", ["1", "2", "b", "Error"], 1, "The key \"b\" holds 2.", 'd = {"a": 1, "b": 2}\nprint(d["b"])'),
        Q("What does this print?", ["{'a': 1}", "{'a': 5}", "{'a': 1, 'a': 5}", "Error"], 1, "Keys are unique - setting one again replaces its value.",
          'd = {"a": 1}\nd["a"] = 5\nprint(d)'),
        Q("What does this print?", ["10", "0", "None", "KeyError"], 1, ".get() gives the default when the key is missing.",
          'stock = {"maize": 10}\nprint(stock.get("beans", 0))'),
        Q("Which is best stored in a dictionary?", ["The order runners finished a race", "Each student's admission number and their name",
                                                     "Some numbers to add up", "One single score"], 1, "Pairs that you look up by a key belong in a dictionary."),
    ]),
    {"title": "Don't crash!", "unit": "Handling errors",
     "intro": "If someone types 'ten' when you expected a number, `int()` crashes with a ValueError. `try:` runs risky code, and `except ValueError:` catches the problem so your program keeps going.",
     "example": 'try:\n    n = int("ten")\nexcept ValueError:\n    print("That is not a number")',
     "task": "Read an age. If it's a whole number print Next year you will be 15 (for 14). If not, print Please type a number",
     "starter": "", "tests": [out("Next year you will be 15", "14"), out("Please type a number", "fourteen"),
                              {"type": "code_has", "pattern": r"\btry\b", "msg": "Use try / except."}],
     "hints": ["try:\n    age = int(input())", "except ValueError:"],
     "solution": 'try:\n    age = int(input())\n    print(f"Next year you will be {age + 1}")\nexcept ValueError:\n    print("Please type a number")'},
    debug(title="Fix the bug: dividing by zero", unit="Handling errors",
          intro="Good code checks for the awkward cases before they cause a crash. An empty list is a classic.",
          task="average(marks) should return the average of a list - and return 0 for an empty list instead of crashing. Fix it.",
          starter="def average(marks):\n    return sum(marks) / len(marks)\n",
          tests=[check("assert average([50, 70]) == 60", "average([50, 70]) should be 60"),
                 check("assert average([]) == 0", "average([]) should return 0, not crash")],
          hints=["What is len([])? What happens when you divide by it?", "Check if the list is empty first and return 0."],
          solution="def average(marks):\n    if len(marks) == 0:\n        return 0\n    return sum(marks) / len(marks)"),
    project("Capstone: Pocket money tracker", "python",
            "Like a mini M-Pesa statement: record money in and money out, never let the balance go below zero, and cope when people type nonsense.",
            [step("Read until done", "Keep reading lines until a line says done. Count the lines (not counting done) and print: Entries: 3",
                  tests=[out("Entries: 3", MONEY), out("Entries: 0", "done")],
                  hints=["while True: ... and break when the line is done."], solution=MONEY_1),
             step("Track the balance", "Each line is in or out and an amount, like in 500 or out 120. Start at 0. After Entries:, print Balance: KES 300",
                  tests=[out("Entries: 3\nBalance: KES 300", MONEY), out("Entries: 2\nBalance: KES 1500", "in 1000\nin 500\ndone")],
                  hints=["kind, amount = line.split()", "Remember int(amount)."], solution=MONEY_2),
             step("No overdraft", "If an out would take the balance below 0, refuse it: print Declined: 200 at that moment, and don't count it as an entry.",
                  tests=[out("Declined: 200\nEntries: 2\nBalance: KES 50", "in 100\nout 200\nout 50\ndone"), out("Entries: 3\nBalance: KES 300", MONEY)],
                  hints=["Check before you subtract: if kind == 'out' and amount > balance:", "continue skips to the next line."], solution=MONEY_3),
             qstep("Explain your tracker", [
                 Q("Lines: in 300, out 500, out 100, done. What's the final balance?", ["KES -300", "KES 200", "KES 300", "KES 0"], 1,
                   "out 500 is declined, then out 100 leaves 200."),
                 Q("Why is while True with break a good fit here?", ["We don't know how many lines are coming", "It's faster than for",
                                                                      "for loops can't read input", "It stops infinite loops"], 0),
             ]),
             step("Bad lines", "People make typos. If a line isn't in or out followed by a whole number (like out abc or hello), print Skipped: out abc and carry on. Skipped lines don't count.",
                  tests=[out("Skipped: out abc\nSkipped: hello\nEntries: 2\nBalance: KES 400", "in 500\nout abc\nhello\nout 100\ndone"),
                         out("Declined: 200\nEntries: 2\nBalance: KES 50", "in 100\nout 200\nout 50\ndone")],
                  hints=["parts = line.split() - then check there are 2 parts.", "try: amount = int(parts[1]) except ValueError:"], solution=MONEY_5)],
            starter="# Pocket money tracker\n",
            stretch="Keep a list of every accepted line and print a mini statement at the end, with the biggest spend highlighted."),
    project("Capstone: Fix the buggy code", "python",
            "A classmate wrote a school library program in a hurry. It looks right - but it has bugs. "
            "Real coders never trust code blindly, not even their own: they test it, fix it, understand it and improve it. That's your job now.",
            [qstep("Test it first", [
                Q("Read the code. What does available() return right now?",
                  ["All three books", "Only Kifo Kisimani and Blossoms of the Savannah", "Only Kifo Kisimani", "Nothing"], 0,
                  "books[title] >= 0 is true for 0 too - that's bug number one."),
                Q("What happens if someone borrows A Doll's House (0 copies)?",
                  ["It says it's not available", "Copies become -1 and it says Borrowed", "Python crashes", "Nothing"], 1,
                  "borrow() never checks if there are copies left - bug number two."),
             ], task="Before changing anything, read the code and predict what it does."),
             step("Fix available()", "Fix available() so it only lists books with at least one copy left.",
                  tests=[check("assert available() == ['Kifo Kisimani', 'Blossoms of the Savannah']",
                               "available() should only list the two books that have copies")],
                  hints=["Look at the comparison inside available()."], solution=LIBRARY_2),
             step("Fix borrow()", "borrow() must refuse when there are no copies: return Sorry, A Doll's House is out (with the real title) and leave the count alone. "
                  "Borrowing still works for books with copies, and unknown books still get We don't have ...",
                  tests=[check("assert borrow(\"A Doll's House\") == \"Sorry, A Doll's House is out\" and books[\"A Doll's House\"] == 0",
                               "Borrowing A Doll's House should return \"Sorry, A Doll's House is out\" and keep 0 copies"),
                         check("assert borrow('Kifo Kisimani') == 'Borrowed Kifo Kisimani' and books['Kifo Kisimani'] == 2",
                               "Borrowing Kifo Kisimani should still work and leave 2 copies"),
                         check("assert borrow('Shamba') == \"We don't have Shamba\"", "Unknown books should still say We don't have ...")],
                  hints=["Inside borrow(), check books[title] == 0 before taking one away."], solution=LIBRARY_3),
             qstep("Explain the bugs", [
                 Q("Why were these bugs easy to miss?", ["The code had syntax errors", "The code ran without crashing, so it looked correct",
                                                        "Other people's code is always wrong", "Python hides bugs"], 1,
                   "Code that runs isn't the same as code that's right. Only testing the edge cases shows it."),
                 Q("What's the best way to use code someone else wrote?", ["Copy it and hand it in", "Never use anyone else's code",
                                                                  "Use it as a start, then test, read and fix it yourself", "Only use it for comments"], 2),
             ]),
             step("Add a feature", "Add give_back(title): it adds one copy back and returns Thanks for returning A Doll's House (with the real title). "
                  "After a return, the book should show up in available() again.",
                  tests=[check("assert give_back(\"A Doll's House\") == \"Thanks for returning A Doll's House\"",
                               "give_back(\"A Doll's House\") should return \"Thanks for returning A Doll's House\""),
                         check("give_back(\"A Doll's House\")\nassert \"A Doll's House\" in available()", "A returned book should appear in available()")],
                  hints=["def give_back(title):", "books[title] = books[title] + 1"], solution=LIBRARY_5)],
            starter=LIBRARY_AI, ai=True,
            stretch="Add a waiting list: when a book is out, borrow() remembers who asked, and give_back() tells you who's next."),
]


# ───────────────────────────── Build It ─────────────────────────────
def files(html="", css="", js=""):
    return {"html": html, "css": css, "js": js}


SHOP_1 = files('<header>\n  <h1>Mama Mboga\'s Fresh Shop</h1>\n  <p>Fresh vegetables from Kiambu, every morning.</p>\n</header>\n')
SHOP_2 = files(SHOP_1["html"] + '<main class="products">\n  <div class="product"><h3>Sukuma wiki</h3><p class="price">KES 20</p></div>\n'
               '  <div class="product"><h3>Tomatoes</h3><p class="price">KES 50</p></div>\n'
               '  <div class="product"><h3>Onions</h3><p class="price">KES 40</p></div>\n</main>\n')
SHOP_3 = files(SHOP_2["html"], "body { font-family: sans-serif; }\n.products { display: flex; gap: 12px; }\n"
               ".product { padding: 12px; border-radius: 12px; background: #F0FDF4; }\n")
SHOP_5 = files(SHOP_3["html"] + '<button id="order">Order on WhatsApp</button>\n<p id="message"></p>\n', SHOP_3["css"],
               "document.querySelector('#order').onclick = () => {\n  document.querySelector('#message').textContent = 'Order received! We will call you.';\n};\n")

TODO_HTML = '<h1>Homework planner</h1>\n<input id="task" placeholder="New task">\n<button id="add">Add</button>\n<ul id="list"></ul>\n'
TODO_2 = files(TODO_HTML, "", "const input = document.querySelector('#task');\nconst list = document.querySelector('#list');\n"
               "document.querySelector('#add').onclick = () => {\n  const li = document.createElement('li');\n  li.textContent = input.value;\n  list.appendChild(li);\n};\n")
TODO_3 = files(TODO_HTML, "", "const input = document.querySelector('#task');\nconst list = document.querySelector('#list');\n"
               "document.querySelector('#add').onclick = () => {\n  const text = input.value.trim();\n  if (!text) return;\n"
               "  const li = document.createElement('li');\n  li.textContent = text;\n  list.appendChild(li);\n  input.value = '';\n};\n")
TODO_5 = files(TODO_HTML, ".done { text-decoration: line-through; opacity: 0.5; }\n",
               "const input = document.querySelector('#task');\nconst list = document.querySelector('#list');\n"
               "document.querySelector('#add').onclick = () => {\n  const text = input.value.trim();\n  if (!text) return;\n"
               "  const li = document.createElement('li');\n  li.textContent = text;\n  li.onclick = () => li.classList.toggle('done');\n"
               "  list.appendChild(li);\n  input.value = '';\n};\n")

QUIZ_AI_HTML = '<h1>Kenya Quiz</h1>\n<p id="question"></p>\n<div id="choices"></div>\n<p id="score">Score: 0</p>\n'
QUIZ_AI_JS = """// Quiz site - written in a hurry by a classmate
const questions = [
  { q: "Capital of Kenya?", choices: ["Mombasa", "Nairobi", "Kisumu"], answer: 1 },
  { q: "Highest mountain in Kenya?", choices: ["Mt Kenya", "Mt Elgon", "Mt Longonot"], answer: 0 },
];
let current = 0;
let score = 0;

function show() {
  const item = questions[current];
  document.querySelector('#question').textContent = item.q;
  const box = document.querySelector('#choices');
  box.innerHTML = '';
  item.choices.forEach((c, i) => {
    const b = document.createElement('button');
    b.textContent = c;
    b.onclick = () => pick(i);
    box.appendChild(b);
  });
}

function pick(i) {
  if (i = questions[current].answer) score++;
  current++;
  document.querySelector('#score').textContent = 'Score: ' + score;
  show();
}

show();
"""
QUIZ_AI_2 = QUIZ_AI_JS.replace("if (i = questions[current].answer)", "if (i === questions[current].answer)")
QUIZ_AI_3 = QUIZ_AI_2.replace("  document.querySelector('#score').textContent = 'Score: ' + score;\n  show();",
                              "  document.querySelector('#score').textContent = 'Score: ' + score;\n"
                              "  if (current === questions.length) {\n"
                              "    document.querySelector('#question').textContent = 'Done! You scored ' + score + '/2';\n"
                              "    document.querySelector('#choices').innerHTML = '';\n    return;\n  }\n  show();")
QUIZ_AI_5 = QUIZ_AI_3.replace("'/2'", "'/' + questions.length").replace(
    '  { q: "Highest mountain in Kenya?", choices: ["Mt Kenya", "Mt Elgon", "Mt Longonot"], answer: 0 },\n',
    '  { q: "Highest mountain in Kenya?", choices: ["Mt Kenya", "Mt Elgon", "Mt Longonot"], answer: 0 },\n'
    '  { q: "Largest lake in Africa?", choices: ["Lake Victoria", "Lake Turkana", "Lake Naivasha"], answer: 0 },\n')

PORT_1 = files('<header>\n  <h1>Amani Otieno</h1>\n  <nav><a href="#about">About</a> <a href="#projects">Projects</a> <a href="#contact">Contact</a></nav>\n</header>\n')
PORT_2 = files(PORT_1["html"] + '<section id="about"><h2>About me</h2><p>Form 3 student who loves maths and making things.</p></section>\n'
               '<section id="projects"><h2>Projects</h2><p>Matatu fare app, class report card, homework planner.</p></section>\n'
               '<footer>Made by Amani on StadiSpace</footer>\n')
PORT_3 = files(PORT_2["html"], "body { font-family: sans-serif; margin: 0; }\nnav { display: flex; gap: 16px; }\n")
PORT_5 = files(PORT_2["html"].replace("<footer>", '<section id="contact"><h2>Contact</h2>\n  <input id="name" placeholder="Your name">\n'
                                      '  <button id="send">Send</button>\n  <p id="thanks"></p>\n</section>\n<footer>'),
               PORT_3["css"], "document.querySelector('#send').onclick = () => {\n  const name = document.querySelector('#name').value;\n"
               "  document.querySelector('#thanks').textContent = 'Thanks, ' + name + '!';\n};\n")

BUILD_EXTRA = [
    {"kind": "web", "title": "Pictures and captions", "unit": "Web pages",
     "intro": "<img> shows a picture: src is where it comes from, and alt describes it for blind users and for when it can't load. <figure> and <figcaption> add a caption.",
     "task": "Add an <img> with a src and an alt that describes it, inside a <figure> with a <figcaption>.",
     "html": "<h2>My favourite place</h2>\n", "css": "", "js": "",
     "checks": [{"type": "attr", "selector": "figure img", "attr": "src", "msg": "Put an <img> with a src inside a <figure>."},
                {"type": "attr", "selector": "img", "attr": "alt", "msg": "Give the image an alt that describes it."},
                {"type": "text", "selector": "figcaption", "msg": "Add a <figcaption> with some text."}],
     "hints": ['<figure>\n  <img src="https://picsum.photos/400/250" alt="Sunset over Lake Naivasha">\n  <figcaption>Lake Naivasha</figcaption>\n</figure>'],
     "solution": files('<figure><img src="https://picsum.photos/400/250" alt="A lake"><figcaption>Lake Naivasha</figcaption></figure>')},
    {"kind": "web", "title": "Tables", "unit": "Web pages",
     "intro": "Tables show data in rows and columns: <table>, then a <tr> for each row. <th> is a header cell and <td> a normal cell.",
     "task": "Make a table of at least 3 football clubs and their points: a header row with <th> cells, then at least 3 rows of data.",
     "html": "<h2>League table</h2>\n", "css": "", "js": "",
     "checks": [{"type": "exists", "selector": "table th", "msg": "Add a header row with <th> cells."},
                {"type": "count", "selector": "table tr", "min": 4, "msg": "Add at least 3 data rows (4 <tr> rows including the header)."}],
     "hints": ["<table>\n  <tr><th>Club</th><th>Points</th></tr>\n  <tr><td>Gor Mahia</td><td>60</td></tr>\n</table>"],
     "solution": files("<table><tr><th>Club</th><th>Pts</th></tr><tr><td>A</td><td>1</td></tr><tr><td>B</td><td>2</td></tr><tr><td>C</td><td>3</td></tr></table>")},
    quiz("HTML checkpoint", "Web pages", [
        Q("Which tag makes the biggest heading?", ["<head>", "<h1>", "<h6>", "<big>"], 1),
        Q("What does this make?", ["A button", "A link that says Visit", "A picture", "A heading"], 1, "<a> with an href is a link.",
          '<a href="https://kenya.go.ke">Visit</a>'),
        Q("Why add alt text to an <img>?", ["It loads faster", "It describes the image for blind users and when it can't load",
                                             "It puts a caption on top", "It changes the colour"], 1),
        Q("Which tag makes a row in a table?", ["<td>", "<tr>", "<th>", "<row>"], 1),
    ]),
    {"kind": "web", "title": "Classes and boxes", "unit": "Styling",
     "intro": "A class lets you style many elements the same way: `class=\"card\"` in HTML, `.card { }` in CSS. padding is space inside the box; border-radius rounds the corners.",
     "task": "Give both divs the class card, then style .card with some padding, a border-radius and a background colour.",
     "html": "<div>Ugali</div>\n<div>Sukuma wiki</div>\n", "css": "", "js": "",
     "checks": [{"type": "count", "selector": ".card", "min": 2, "msg": "Give both divs class=\"card\"."},
                {"type": "style", "selector": ".card", "prop": "padding-top", "not": "0px", "msg": "Add padding to .card."},
                {"type": "style", "selector": ".card", "prop": "border-top-left-radius", "not": "0px", "msg": "Round the corners with border-radius."},
                {"type": "style", "selector": ".card", "prop": "background-color", "not": "rgba(0, 0, 0, 0)", "msg": "Give .card a background-color."}],
     "hints": ['<div class="card">Ugali</div>', ".card { padding: 16px; border-radius: 12px; background-color: #FEF3C7; }"],
     "solution": files('<div class="card">U</div><div class="card">S</div>', ".card{padding:16px;border-radius:12px;background-color:#FEF3C7}")},
    {"kind": "web", "title": "Side by side", "unit": "Styling",
     "intro": "`display: flex` lines up the boxes inside a container in a row. `gap` adds space between them. Most modern layouts are built this way.",
     "task": "Put the three cards side by side: give the .row wrapper display: flex and a gap.",
     "html": '<div class="row">\n  <div class="card">Maths</div>\n  <div class="card">English</div>\n  <div class="card">Science</div>\n</div>\n',
     "css": ".card { padding: 16px; background: #EDE9FE; border-radius: 12px; }\n", "js": "",
     "checks": [{"type": "style", "selector": ".row", "prop": "display", "not": "block", "msg": "Give .row display: flex."},
                {"type": "style", "selector": ".row", "prop": "column-gap", "not": "normal", "msg": "Add a gap between the cards."}],
     "hints": [".row { display: flex; gap: 12px; }"],
     "solution": files('<div class="row"><div class="card">M</div></div>', ".row{display:flex;gap:12px}")},
    quiz("CSS checkpoint", "Styling", [
        Q("What turns red?", ["Only the first paragraph", "Every <p> paragraph", "The whole page", "Nothing"], 1, "A tag name selects every element of that type.",
          "p { color: red; }"),
        Q("How do you select elements with class=\"card\"?", ["card", "#card", ".card", "<card>"], 2, "A dot means class; # means id."),
        Q("What's the difference between padding and margin?", ["padding is space inside the border; margin is space outside it", "They're the same",
                                                                  "margin is inside the border", "padding changes the colour"], 0),
        Q("What does display: flex on a container do?", ["Hides it", "Lines its children up in a row", "Makes the text bold", "Makes it bigger"], 1),
    ]),
    project("Capstone: Mama Mboga's shop", "web",
            "A real client! Mama Mboga sells vegetables in Kiambu and wants a simple page customers can see on their phones. Build it step by step.",
            [step("Header", "Start with a <header> containing an <h1> with the shop's name and a <p> saying what it sells.",
                  checks=[{"type": "text", "selector": "header h1", "msg": "Put the shop name in an <h1> inside <header>."},
                          {"type": "text", "selector": "header p", "msg": "Add a <p> about the shop inside the header."}],
                  hints=["<header>\n  <h1>Mama Mboga's Fresh Shop</h1>\n  <p>...</p>\n</header>"], solution=SHOP_1),
             step("Products", "Add a <main class=\"products\"> with at least 3 product cards: each a <div class=\"product\"> with a name and a <p class=\"price\">.",
                  checks=[{"type": "count", "selector": ".products .product", "min": 3, "msg": "Add at least 3 .product cards inside .products."},
                          {"type": "count", "selector": ".product .price", "min": 3, "msg": "Each product needs a <p class=\"price\">."}],
                  hints=['<div class="product"><h3>Tomatoes</h3><p class="price">KES 50</p></div>'], solution=SHOP_2),
             step("Make it look good", "Style it: a font for the page, the cards side by side (flex) and padding on each card.",
                  checks=[{"type": "style", "selector": "body", "prop": "font-family", "not": "\"Times New Roman\"", "msg": "Set a font-family on body."},
                          {"type": "style", "selector": ".products", "prop": "display", "not": "block", "msg": "Put the cards side by side: .products { display: flex; }"},
                          {"type": "style", "selector": ".product", "prop": "padding-top", "not": "0px", "msg": "Give .product some padding."}],
                  hints=[".products { display: flex; gap: 12px; }", ".product { padding: 12px; border-radius: 12px; }"], solution=SHOP_3),
             qstep("Explain your page", [
                 Q("Why give every card class=\"product\" instead of styling each one separately?",
                   ["Classes load faster", "One CSS rule styles them all, and new products get the style for free", "HTML needs classes", "It changes the order"], 1),
                 Q("Most of Mama Mboga's customers use phones. What matters most?", ["Big animations", "Text and buttons that are easy to read and tap",
                                                                                     "Lots of pictures", "A dark theme"], 1),
             ]),
             step("Order button", "Add a <button id=\"order\"> and a <p id=\"message\">. When the button is clicked, #message should say Order received!",
                  checks=[{"type": "click", "selector": "#order"},
                          {"type": "text", "selector": "#message", "contains": "Order received", "msg": "Clicking #order should show Order received! in #message."}],
                  hints=["document.querySelector('#order').onclick = () => { ... }"], solution=SHOP_5)],
            starter=files("<!-- Mama Mboga's shop -->\n"),
            stretch="Add a basket: clicking a product adds its price to a running total shown at the bottom."),
    {"kind": "web", "title": "Click counter", "unit": "Interactive pages",
     "intro": "JavaScript variables made with `let` can change. Each click can update a variable, then show its new value on the page.",
     "task": "Each click on #plus should add 1 to the number shown in #count (it starts at 0).",
     "html": '<p id="count">0</p>\n<button id="plus">+1</button>\n', "css": "", "js": "let count = 0;\n",
     "checks": [{"type": "click", "selector": "#plus"}, {"type": "click", "selector": "#plus"}, {"type": "click", "selector": "#plus"},
                {"type": "text", "selector": "#count", "contains": "3", "msg": "After 3 clicks, #count should show 3."}],
     "hints": ["document.querySelector('#plus').onclick = () => { count = count + 1; ... }", "Show it: document.querySelector('#count').textContent = count;"],
     "solution": files('<p id="count">0</p><button id="plus">+</button>', "",
                       "let count=0;document.querySelector('#plus').onclick=()=>{count++;document.querySelector('#count').textContent=count;};")},
    parsons("Order it: show and hide", "Interactive pages", "Build the code that hides #box, then shows it again, each time #toggle is clicked.",
            ["const btn = document.querySelector('#toggle');", "const box = document.querySelector('#box');", "btn.onclick = () => {",
             "  box.hidden = !box.hidden;", "};"],
            distractors=["  box.hidden = true;"],
            also=[["const box = document.querySelector('#box');", "const btn = document.querySelector('#toggle');", "btn.onclick = () => {",
                   "  box.hidden = !box.hidden;", "};"]],
            hints=["Find the elements before you use them.", "!box.hidden flips true to false and back."]),
    quiz("JavaScript checkpoint", "Interactive pages", [
        Q("What appears in the console?", ["5", "6", "51", "Error"], 1, "n goes from 5 to 6.", "let n = 5;\nn = n + 1;\nconsole.log(n);"),
        Q("What appears in the console?", ["6", "51", "Error", "5 1"], 1, "Text + number joins them. Use Number() first.", 'console.log("5" + 1);'),
        Q("What does document.querySelector('#msg') do?", ["Creates a new element", "Finds the element with id msg", "Deletes #msg", "Changes its colour"], 1),
        Q("When does the code inside btn.onclick = () => { ... } run?", ["Straight away", "Every time the button is clicked", "Only once ever", "When the page closes"], 1),
    ]),
    project("Capstone: Homework planner", "web",
            "Build a real to-do app for homework: add tasks, ignore empty ones, and tick them off when they're done.",
            [step("The form", "Make the parts: an <input id=\"task\">, a <button id=\"add\"> and an empty <ul id=\"list\">.",
                  checks=[{"type": "exists", "selector": "input#task", "msg": "Add <input id=\"task\">."},
                          {"type": "exists", "selector": "button#add", "msg": "Add <button id=\"add\">."},
                          {"type": "exists", "selector": "ul#list", "msg": "Add an empty <ul id=\"list\">."}],
                  solution=files(TODO_HTML)),
             step("Add tasks", "When #add is clicked, add what's typed in #task to the list as a new <li>.",
                  checks=[{"type": "fill", "selector": "#task", "value": "Maths homework"}, {"type": "click", "selector": "#add"},
                          {"type": "text", "selector": "#list li", "contains": "Maths homework", "msg": "Clicking Add should put the task in a new <li>."},
                          {"type": "fill", "selector": "#task", "value": "Read Kifo Kisimani"}, {"type": "click", "selector": "#add"},
                          {"type": "count", "selector": "#list li", "min": 2, "msg": "A second task should add a second <li>."}],
                  hints=["const li = document.createElement('li');", "li.textContent = input.value; list.appendChild(li);"], solution=TODO_2),
             step("Tidy up", "Two fixes: don't add a task when the box is empty, and clear the box after adding.",
                  checks=[{"type": "fill", "selector": "#task", "value": "   "}, {"type": "click", "selector": "#add"},
                          {"type": "count", "selector": "#list li", "max": 0, "msg": "An empty (or spaces-only) task shouldn't be added."},
                          {"type": "fill", "selector": "#task", "value": "Revise"}, {"type": "click", "selector": "#add"},
                          {"type": "value", "selector": "#task", "equals": "", "msg": "Clear the input after adding a task."}],
                  hints=["const text = input.value.trim(); if (!text) return;", "input.value = '';"], solution=TODO_3),
             qstep("Explain your app", [
                 Q("Why use .trim() before checking if the task is empty?", ["It makes text shorter", "So a task of only spaces counts as empty",
                                                                             "It's needed for createElement", "It saves the task"], 1),
                 Q("What does document.createElement('li') do?", ["Finds an <li>", "Makes a brand-new <li> that isn't on the page yet",
                                                                  "Deletes the list", "Adds a class"], 1, "It only appears once you appendChild it."),
             ]),
             step("Tick it off", "Clicking a task should mark it done by toggling the class done on that <li> - and style .done (try a line through it).",
                  checks=[{"type": "fill", "selector": "#task", "value": "Wash uniform"}, {"type": "click", "selector": "#add"},
                          {"type": "click", "selector": "#list li"},
                          {"type": "class", "selector": "#list li", "name": "done", "msg": "Clicking a task should add the class done to it."}],
                  hints=["li.onclick = () => li.classList.toggle('done');", ".done { text-decoration: line-through; }"], solution=TODO_5)],
            starter=files("<!-- Homework planner -->\n"),
            stretch="Show how many tasks are left, and add a button that clears all the finished ones."),
    {"kind": "python", "title": "Mean grade calculator", "unit": "Python apps",
     "intro": "The most useful programs save people time. A dictionary turns each grade into points, a loop adds them up, and maths does the rest.",
     "example": 'points = {"A": 12, "B": 9}\nprint(points["B"])',
     "task": "Read 5 grades, one per line (A to E, capitals or not). Points are A=12, B=9, C=6, D=3, E=1. Print Total points: 40 and then Mean: 8.0 (1 decimal place).",
     "starter": 'points = {"A": 12, "B": 9, "C": 6, "D": 3, "E": 1}\n',
     "tests": [out("Total points: 40\nMean: 8.0", "A\nA\nB\nC\nE"), out("Total points: 30\nMean: 6.0", "B\nb\nC\nD\nD"),
               out("Total points: 42\nMean: 8.4", "A\nB\nB\nC\nC")],
     "hints": ["total += points[input().strip().upper()]", 'print(f"Mean: {total / 5:.1f}")'],
     "solution": 'points = {"A": 12, "B": 9, "C": 6, "D": 3, "E": 1}\ntotal = 0\nfor _ in range(5):\n    total += points[input().strip().upper()]\n'
                 'print(f"Total points: {total}")\nprint(f"Mean: {total / 5:.1f}")'},
    project("Capstone: Fix the broken quiz site", "web",
            "Someone built a quiz website in a rush. It looks finished - but it scores wrong answers as right and crashes at the end. "
            "Test it, fix it, understand it, then make it yours.",
            [qstep("Test it first", [
                Q("Click the WRONG answer (Mombasa) on question 1. What happens to the score?", ["It stays at 0", "It goes up to 1 anyway",
                                                                                                "The page crashes", "It goes down to -1"], 1,
                  "if (i = ...) puts a value in i instead of comparing - and 1 counts as true."),
                Q("What's wrong with if (i = questions[current].answer)?", ["= stores a value; it should be === to compare", "answer should be text",
                                                                            "score++ is wrong", "Nothing"], 0),
             ], task="Play the quiz in the preview first, and read the code."),
             step("Fix the scoring", "Fix the comparison so only the right answer scores a point.",
                  checks=[{"type": "click", "selector": "#choices button:nth-child(1)"},
                          {"type": "text", "selector": "#score", "contains": "Score: 0", "msg": "A wrong answer (Mombasa) should leave the score at 0."},
                          {"type": "click", "selector": "#choices button:nth-child(1)"},
                          {"type": "text", "selector": "#score", "contains": "Score: 1", "msg": "The right answer (Mt Kenya) should score 1."}],
                  hints=["Compare with ===, not ="], solution=files(QUIZ_AI_HTML, "", QUIZ_AI_2)),
             step("No more crash", "After the last question the site breaks. Instead, show Done! You scored 2/2 (the real score) in #question and empty #choices.",
                  checks=[{"type": "click", "selector": "#choices button:nth-child(2)"}, {"type": "click", "selector": "#choices button:nth-child(1)"},
                          {"type": "text", "selector": "#question", "contains": "Done! You scored 2/2", "msg": "After the last question, #question should say Done! You scored 2/2."},
                          {"type": "count", "selector": "#choices button", "max": 0, "msg": "The answer buttons should disappear at the end."}],
                  hints=["In pick(), after current++: if (current === questions.length) { ... return; }"], solution=files(QUIZ_AI_HTML, "", QUIZ_AI_3)),
             qstep("Explain the bugs", [
                 Q("Which bug would a quick look most likely miss?", ["= instead of ===", "A missing <h1>", "The page title", "The button colour"], 0,
                   "One character - and the code still runs."),
                 Q("Before you hand in code you didn't write yourself, you should...", ["Run it once", "Test the tricky cases, read every line and be able to explain it",
                                                                         "Add more comments", "Ask a friend if it looks fine"], 1),
             ]),
             step("Make it yours", "Add a third question of your own, and make the finish line use the real number of questions (not a fixed 2).",
                  checks=[{"type": "click", "selector": "#choices button"}, {"type": "click", "selector": "#choices button"},
                          {"type": "click", "selector": "#choices button"},
                          {"type": "text", "selector": "#question", "contains": "/3", "msg": "With 3 questions, the finish line should end in /3."}],
                  hints=["Add another { q: ..., choices: [...], answer: ... } to the list.", "Use questions.length instead of 2."],
                  solution=files(QUIZ_AI_HTML, "", QUIZ_AI_5))],
            starter=files(QUIZ_AI_HTML, "button { margin: 4px; padding: 8px 14px; }\n", QUIZ_AI_JS), ai=True,
            stretch="Add a timer: 10 seconds per question, and the answer counts as wrong when time runs out."),
    project("Your portfolio", "web",
            "Your final project: a portfolio that shows who you are and what you've built. This is the page you'll send to schools, "
            "clubs and future employers - make it yours.",
            [step("Header and menu", "A <header> with your name in an <h1>, and a <nav> with at least 3 links.",
                  checks=[{"type": "text", "selector": "header h1", "msg": "Put your name in an <h1> inside <header>."},
                          {"type": "count", "selector": "nav a", "min": 3, "msg": "Add a <nav> with at least 3 <a> links."}],
                  hints=['<nav><a href="#about">About</a> <a href="#projects">Projects</a> <a href="#contact">Contact</a></nav>'], solution=PORT_1),
             step("Sections", "Add at least 2 <section>s, each with an <h2> (try About me and Projects), and a <footer>.",
                  checks=[{"type": "count", "selector": "section h2", "min": 2, "msg": "Add at least 2 <section>s, each with an <h2>."},
                          {"type": "exists", "selector": "footer", "msg": "Finish with a <footer>."}],
                  hints=['<section id="about"><h2>About me</h2><p>...</p></section>'], solution=PORT_2),
             step("Style it", "Give the page a font, and lay the menu links out in a row with flex.",
                  checks=[{"type": "style", "selector": "body", "prop": "font-family", "not": "\"Times New Roman\"", "msg": "Set a font-family on body."},
                          {"type": "style", "selector": "nav", "prop": "display", "not": "block", "msg": "Lay the menu out with nav { display: flex; }"}],
                  hints=["nav { display: flex; gap: 16px; }"], solution=PORT_3),
             qstep("Think like a pro", [
                 Q("Why use <header>, <nav>, <section> and <footer> instead of plain <div>s?", ["They look nicer",
                                                                                                "They describe the page, which helps screen readers and search engines",
                                                                                                "They load faster", "Browsers need them"], 1),
                 Q("What makes a portfolio stand out?", ["Lots of animations", "Real projects you built, explained in your own words",
                                                     "Long paragraphs", "A dark background"], 1),
             ]),
             step("Contact form", "Add an <input id=\"name\">, a <button id=\"send\"> and a <p id=\"thanks\">. Clicking send shows Thanks, Amina! (with the name typed).",
                  checks=[{"type": "fill", "selector": "#name", "value": "Amina"}, {"type": "click", "selector": "#send"},
                          {"type": "text", "selector": "#thanks", "contains": "Thanks, Amina!", "msg": "Clicking send should show Thanks, NAME! in #thanks."}],
                  hints=["const name = document.querySelector('#name').value;"], solution=PORT_5)],
            starter=files("<!-- Your portfolio -->\n"),
            stretch="Add a Projects section with links to the project pages you've earned on StadiSpace Code."),
]

# The Build It path, in order. Titles come from content.BUILD or BUILD_EXTRA (BUILD_EXTRA wins).
BUILD_ORDER = [
    "My first web page", "Lists and links", "Pictures and captions", "Tables", "HTML checkpoint",
    "Make it stylish", "Classes and boxes", "Side by side", "CSS checkpoint",
    "Capstone: Mama Mboga's shop",
    "A button that talks", "Click counter", "Order it: show and hide", "Build a calculator", "JavaScript checkpoint",
    "Capstone: Homework planner",
    "Quiz app", "Text adventure", "Mean grade calculator",
    "Capstone: Fix the broken quiz site",
    "Your portfolio",
]
BUILD_UNITS = {"Make it stylish": "Styling"}
