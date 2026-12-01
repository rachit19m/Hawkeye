from scipy.io import loadmat

data = loadmat("V_DRONE_001_LABELS.mat")

gtruth = data["gTruth"]

print(gtruth["ObjectMetadata"])