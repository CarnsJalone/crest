import sys, vtracer
src, out, mode = sys.argv[1], sys.argv[2], sys.argv[3]
c = vtracer.Config.bw() if mode != 'color' else vtracer.Config()
c.mode = 'spline'
c.filter_speckle = 6
c.corner_threshold = 60
c.length_threshold = 4.0
c.splice_threshold = 45
c.path_precision = 2
if mode == 'color':
    c.hierarchical = 'stacked'
    c.color_precision = int(sys.argv[4]) if len(sys.argv) > 4 else 7
    c.layer_difference = int(sys.argv[5]) if len(sys.argv) > 5 else 10
    c.filter_speckle = int(sys.argv[6]) if len(sys.argv) > 6 else 6
c.convert_file(src, out)
