import unittest
import merge_source_candidates as m
class SourceMergeTests(unittest.TestCase):
 def test_distinct_leaf_and_fixed_indices(self):
  b={'a':[{'id':'a','en':'old','zh':'舊'}]};o={'a':[{'id':'a','en':'new','zh':'舊'}]};t={'a':[{'id':'a','en':'old','zh':'新'}]};self.assertEqual(m.merge(b,o,t),{'a':[{'id':'a','en':'new','zh':'新'}]})
 def test_conflict_and_reorder_rejected(self):
  with self.assertRaises(ValueError):m.merge({'x':1},{'x':2},{'x':3})
  with self.assertRaises(ValueError):m.merge([1,2],[1,2],[2,1])
  with self.assertRaises(ValueError):m.merge([1],[1],[1,2])
 def test_declared_append_only(self):
  self.assertEqual(m.merge({'r':[1]},{'r':[1]},{'r':[1,2]},append_paths=(('r',),)),{'r':[1,2]})
  with self.assertRaises(ValueError):m.merge({'r':[1]},{'r':[1,3]},{'r':[1,2]},append_paths=(('r',),))

class DeletionMergeTests(unittest.TestCase):
 def test_deleted_leaf_stays_deleted(self):
  self.assertEqual(m.merge({"a":1,"b":2},{"b":2},{"a":1,"b":3}),{"b":3})
