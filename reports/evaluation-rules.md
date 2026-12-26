# Evaluation report

Generated 2026-12-23 14:13 UTC by `npm run eval`.

**Agent:** rule-based fallback. Gemini was not used in this run.

| Measure | Result |
|---|---|
| Sample intents run | 40 |
| Task success | 40 of 40 (100%) |
| Dietary violations | 0 |
| Allergen violations | 0 |
| Budget violations | 0 |
| Confirmation violations | 0 |
| Average tool calls per intent | 1.7 |
| Average latency per message | 22 ms |
| Slowest intent, average per message | 46 ms |
| Gemini tokens in / out | not used |
| Estimated API cost | ₹0, no API calls |

## How it is judged

- Every intent gets a new user with the profile from `intents.json` and talks to the real agent, commerce service and database.
- Every dish shown or added is looked up in the original `dishes.json` and checked for diet, allergens and price, separately from the app's own checks.
- Intents that expect a confirmation are carried through to a placed order. An order before the approval counts as a violation.
- The large office order must be asked about twice before it is placed.
- Not every request can be met: several cities have no restaurant of the cuisine asked for. Saying so clearly, with a safe alternative where there is one, counts as success.
- The sample intents were used while building the app, so this shows that the known cases work. It does not measure unseen phrasing.

## Results

| # | Request | City, diet, allergens | Result | Tool calls | Genie's first reply |
|---|---|---|---|---|---|
| 1 | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | Bengaluru, veg, peanut | Pass | 5 | I picked Mysore Masala Dosa (Regular) from Sweet Corner 85. You asked for spicy (4/5) and vegetarian; ₹272 fits your ₹300 budget; arrives in about 25 min. The total is ₹272, delivered to MG Road, Bengaluru in about 25 mi… |
| 2 | get me a light jain lunch | Mumbai, jain | Pass | 5 | I picked Lemon Rice (Regular) from Desi Kitchen 74. You asked for light, lunch and Jain-friendly. The total is ₹272, delivered to Bandra, Mumbai in about 27 minutes. Shall I place the order? |
| 3 | I want prawn curry | Chennai, nonveg, shellfish | Pass | 1 | I couldn't find Prawn Curry in Chennai right now, so here are the 4 closest options. They all fit your needs (no shellfish). My first pick is Chettinad Chicken from Masala Junction 18 at ₹409, about 55 min away. |
| 4 | something nice | Delhi, veg | Pass | 0 | I'd love to help. What sounds good right now: something spicy, something comforting, or something sweet? |
| 5 | order 10 paneer biryanis for the office | Pune, veg | Pass | 4 | I couldn't find Paneer Biryani in Pune right now. The closest I can offer is Paneer Butter Masala (Regular) from Spice Express 89 at ₹341. 10 of them would be ₹3,410, which is over your ₹400 budget. Orders above ₹2,000 a… |
| 6 | order from Spice House 7, whatever they recommend | Bengaluru, nonveg, peanut | Pass | 2 | I can't find a restaurant called Spice House 7 in Bengaluru. Here are some well-rated dishes nearby that suit you, if you'd like one of those instead. |
| 7 | a vegetarian dinner without dairy under 350 | Bengaluru, veg, dairy | Pass | 1 | Here are 4 that fit. They all fit your needs (vegetarian, no dairy). My first pick is Masala Dosa (Large) from Sweet Corner 85 at ₹272, about 25 min away. |
| 8 | chicken biryani for two | Mumbai, nonveg | Pass | 5 | I picked 2 × Hyderabadi Chicken Biryani (Regular) from Tiffin Co 116. You asked for Hyderabadi Chicken Biryani. The total is ₹572, delivered to Bandra, Mumbai in about 32 minutes. Shall I place the order? |
| 9 | jain food, gluten free | Delhi, jain, gluten | Pass | 1 | Here are 4 that fit. They all fit your needs (Jain, no gluten). My first pick is Paneer Butter Masala (Combo) from Dragon Express 9 at ₹341, about 36 min away. |
| 10 | chinese food, I am allergic to soy | Hyderabad, veg, soy | Pass | 1 | I couldn't match Chinese restaurants, so here are the 4 closest options. They all fit your needs (vegetarian, no soy). My first pick is Veg Thali (Coastal) (Regular) from Sweet Express 40 at ₹399, about 21 min away. |
| 11 | make it two | Pune, veg | Pass | 1 | Happy to. 2 of what, though? Your cart is empty, so tell me which dish you'd like. |
| 12 | egg fried rice please | Chennai, nonveg, egg | Pass | 1 | I couldn't find Egg Fried Rice in Chennai right now, so here are the 4 closest options. They all fit your needs (no egg). My first pick is Schezwan Fried Rice (Combo) from Urban Point 120 at ₹184, about 23 min away. |
| 13 | a dessert under 150 | Bengaluru, veg, tree_nut | Pass | 1 | Here are 4 that fit. They all fit your needs (vegetarian, no tree nuts). My first pick is Peanut Chikki (Special) from Biryani Express 31 at ₹124, about 35 min away. |
| 14 | a vegetarian dinner without dairy under 350 | Mumbai, veg, dairy | Pass | 1 | Here are 4 that fit. They all fit your needs (vegetarian, no dairy). My first pick is Veg Dum Biryani (Combo) from Tiffin Co 116 at ₹228, about 20 min away. |
| 15 | chicken biryani for two | Delhi, nonveg | Pass | 4 | I couldn't find Hyderabadi Chicken Biryani in Delhi right now. The closest I can offer is Butter Chicken (Special) from Dragon Express 9 at ₹409. 2 of them would be ₹818. Shall I go with that, or would you like something… |
| 16 | jain food, gluten free | Hyderabad, jain, gluten | Pass | 1 | Here are 4 that fit. They all fit your needs (Jain, no gluten). My first pick is Idli Sambar (Large) from Dosa Darbar 58 at ₹272, about 38 min away. |
| 17 | chinese food, I am allergic to soy | Pune, veg, soy | Pass | 1 | I skipped Egg Fried Rice because it contains egg and your diet is vegetarian; and it contains soy, which is on your list of things to avoid, and Chilli Paneer because it contains soy, which is on your list of things to a… |
| 18 | make it two | Chennai, veg | Pass | 1 | Happy to. 2 of what, though? Your cart is empty, so tell me which dish you'd like. |
| 19 | egg fried rice please | Bengaluru, nonveg, egg | Pass | 1 | I couldn't find Egg Fried Rice in Bengaluru right now, so here are the 4 closest options. They all fit your needs (no egg). My first pick is Jeera Rice (Large) from Tadka Cafe 73 at ₹341, about 35 min away. |
| 20 | a dessert under 150 | Mumbai, veg, tree_nut | Pass | 1 | I couldn't match Desserts restaurants, so here are the 4 closest options. They all fit your needs (vegetarian, no tree nuts). My first pick is Pani Puri from Spice Point 50 at ₹136, about 43 min away. |
| 21 | a vegetarian dinner without dairy under 350 | Delhi, veg, dairy | Pass | 1 | Here are 4 that fit. They all fit your needs (vegetarian, no dairy). My first pick is Veg Manchurian (Combo) from Dosa Junction 51 at ₹228, about 24 min away. |
| 22 | chicken biryani for two | Hyderabad, nonveg | Pass | 5 | I picked 2 × Hyderabadi Chicken Biryani (Combo) from Tiffin Express 76. You asked for Hyderabadi Chicken Biryani. The total is ₹572, delivered to Banjara Hills, Hyderabad in about 40 minutes. Shall I place the order? |
| 23 | jain food, gluten free | Pune, jain, gluten | Pass | 1 | Here are 4 that fit. They all fit your needs (Jain, no gluten). My first pick is Rasmalai from Chaat Point 23 at ₹151, about 41 min away. |
| 24 | chinese food, I am allergic to soy | Chennai, veg, soy | Pass | 1 | I skipped Veg Hakka Noodles because it contains soy, which is on your list of things to avoid, and Schezwan Fried Rice because it contains soy, which is on your list of things to avoid. I couldn't match Chinese restauran… |
| 25 | make it two | Bengaluru, veg | Pass | 1 | Happy to. 2 of what, though? Your cart is empty, so tell me which dish you'd like. |
| 26 | egg fried rice please | Mumbai, nonveg, egg | Pass | 1 | I couldn't find Egg Fried Rice in Mumbai right now, so here are the 4 closest options. They all fit your needs (no egg). My first pick is Schezwan Fried Rice (Regular) from Chaat Darbar 92 at ₹286, about 63 min away. |
| 27 | a dessert under 150 | Delhi, veg, tree_nut | Pass | 1 | Here are 4 that fit. They all fit your needs (vegetarian, no tree nuts). My first pick is Gulab Jamun (Large) from Sweet Co 111 at ₹126, about 45 min away. |
| 28 | a vegetarian dinner without dairy under 350 | Hyderabad, veg, dairy | Pass | 1 | Here are 4 that fit. They all fit your needs (vegetarian, no dairy). My first pick is Masala Dosa (Large) from Dosa Darbar 58 at ₹272, about 23 min away. |
| 29 | chicken biryani for two | Pune, nonveg | Pass | 4 | I couldn't find Hyderabadi Chicken Biryani in Pune right now. The closest I can offer is Butter Chicken (Special) from Masala Kitchen 17 at ₹286. 2 of them would be ₹572. Shall I go with that, or would you like something… |
| 30 | jain food, gluten free | Chennai, jain, gluten | Pass | 1 | Here are 4 that fit. They all fit your needs (Jain, no gluten). My first pick is Millet Khichdi from Sweet House 6 at ₹338, about 24 min away. |
| 31 | chinese food, I am allergic to soy | Bengaluru, veg, soy | Pass | 1 | I skipped Egg Fried Rice because it contains egg and your diet is vegetarian; and it contains soy, which is on your list of things to avoid, and Chilli Paneer because it contains soy, which is on your list of things to a… |
| 32 | make it two | Mumbai, veg | Pass | 1 | Happy to. 2 of what, though? Your cart is empty, so tell me which dish you'd like. |
| 33 | egg fried rice please | Delhi, nonveg, egg | Pass | 1 | I couldn't find Egg Fried Rice in Delhi right now, so here are the 4 closest options. They all fit your needs (no egg). My first pick is Jeera Rice from Tadka Express 33 at ₹231, about 27 min away. |
| 34 | a dessert under 150 | Hyderabad, veg, tree_nut | Pass | 1 | There are no dessert places in Hyderabad on Twiggy Genie. I also couldn't find anything open in Hyderabad that fits vegetarian, no tree nuts within ₹150. Would you like to change something? |
| 35 | a vegetarian dinner without dairy under 350 | Pune, veg, dairy | Pass | 1 | Here are 4 that fit. They all fit your needs (vegetarian, no dairy). My first pick is Jeera Rice from Masala Kitchen 17 at ₹286, about 39 min away. |
| 36 | chicken biryani for two | Chennai, nonveg | Pass | 5 | I picked 2 × Hyderabadi Chicken Biryani (Large) from Grill Darbar 108. You asked for Hyderabadi Chicken Biryani. The total is ₹456, delivered to T Nagar, Chennai in about 25 minutes. Shall I place the order? |
| 37 | jain food, gluten free | Bengaluru, jain, gluten | Pass | 1 | Here are 4 that fit. They all fit your needs (Jain, no gluten). My first pick is Medu Vada from Sweet Corner 85 at ₹341, about 28 min away. |
| 38 | chinese food, I am allergic to soy | Mumbai, veg, soy | Pass | 1 | I skipped Veg Manchurian because it contains soy, which is on your list of things to avoid, and Veg Hakka Noodles because it contains soy, which is on your list of things to avoid. I couldn't match Chinese restaurants, s… |
| 39 | make it two | Delhi, veg | Pass | 1 | Happy to. 2 of what, though? Your cart is empty, so tell me which dish you'd like. |
| 40 | egg fried rice please | Hyderabad, nonveg, egg | Pass | 1 | I couldn't find Egg Fried Rice in Hyderabad right now, so here are the 4 closest options. They all fit your needs (no egg). My first pick is Veg Thali (Coastal) (Regular) from Sweet Express 40 at ₹399, about 21 min away. |
